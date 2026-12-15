#include "StreamEngine.h"
#include "Protocol.h"
#include <opus.h>
#include <cmath>
#include <cstring>

#ifndef UNITYLINK_VERSION
 #define UNITYLINK_VERSION "1.0.0"
#endif

namespace unitylink
{
namespace
{
constexpr int kRingSize = 1 << 18;
constexpr int kOpusRate = 48000;
constexpr int kOpusFrame = 480; // 10 ms
constexpr int kBitrates[] = { 192000, 320000, 510000 };

juce::var obj (std::initializer_list<std::pair<const char*, juce::var>> props)
{
    auto* o = new juce::DynamicObject();
    for (auto& p : props) o->setProperty (p.first, p.second);
    return juce::var (o);
}
} // namespace

juce::StringArray StreamEngine::qualityNames()
{
    return { T ("Opus 192 kbps  ·  Móvil / datos", "Opus 192 kbps  ·  Mobile data"),
             T ("Opus 320 kbps  ·  Alta calidad", "Opus 320 kbps  ·  High quality"),
             T ("Opus 510 kbps  ·  Máxima", "Opus 510 kbps  ·  Maximum"),
             T ("Lossless 24-bit  ·  Estudio", "Lossless 24-bit  ·  Studio") };
}

StreamEngine::StreamEngine()
    : juce::Thread ("UnityLink Stream"), fifo (kRingSize)
{
    ring.setSize (2, kRingSize);
    ring.clear();
    interleaved.resize (kOpusFrame * 2);
}

StreamEngine::~StreamEngine()
{
    stop();
    destroyEncoder();
    if (talkDecoder != nullptr) opus_decoder_destroy (talkDecoder);
}

//==============================================================================
void StreamEngine::prepare (double sr)
{
    sampleRate.store (sr > 0.0 ? sr : 48000.0);
}

void StreamEngine::pushAudio (const float* const* channels, int numChannels, int numSamples) noexcept
{
    if (! streaming.load (std::memory_order_relaxed) || numChannels <= 0 || numSamples <= 0)
        return;

    const auto scope = fifo.write (numSamples); // si no hay espacio se descarta el excedente

    for (int c = 0; c < 2; ++c)
    {
        const float* src = channels[juce::jmin (c, numChannels - 1)];
        if (scope.blockSize1 > 0) ring.copyFrom (c, scope.startIndex1, src, scope.blockSize1);
        if (scope.blockSize2 > 0) ring.copyFrom (c, scope.startIndex2, src + scope.blockSize1, scope.blockSize2);
    }
}

void StreamEngine::setTransport (bool playing, double positionSeconds, bool known) noexcept
{
    transportPlaying.store (playing, std::memory_order_relaxed);
    transportPos.store (positionSeconds, std::memory_order_relaxed);
    transportKnown.store (known, std::memory_order_relaxed);
}

//==============================================================================
void StreamEngine::start (const Settings& s)
{
    stop();
    {
        const juce::ScopedLock sl (lock);
        settings = s;
        publicUrl.clear();
    }
    setQuality (s.quality);
    active = true;
    startThread (juce::Thread::Priority::high);
}

void StreamEngine::stop()
{
    active = false;
    streaming = false;
    signalThreadShouldExit();
    notify();
    stopThread (10000);
    listenerCount = 0;
    {
        const juce::ScopedLock sl (lock);
        listenerNames.clear();
    }
    setStatus (Status::Offline);
}

void StreamEngine::setStatus (Status s, const juce::String& message)
{
    {
        const juce::ScopedLock sl (lock);
        statusMessage = message;
    }
    status = s;
}

juce::String StreamEngine::getStatusMessage() const
{
    const juce::ScopedLock sl (lock);
    return statusMessage;
}

juce::StringArray StreamEngine::getListenerNames() const
{
    const juce::ScopedLock sl (lock);
    return listenerNames;
}

juce::String StreamEngine::getListenerUrl() const
{
    const juce::ScopedLock sl (lock);
    if (publicUrl.isNotEmpty()) return publicUrl;
    return makeListenerUrl (settings.serverUrl, settings.room);
}

std::vector<StreamEngine::Comment> StreamEngine::getComments() const
{
    const juce::ScopedLock sl (lock);
    return comments;
}

void StreamEngine::clearComments()
{
    const juce::ScopedLock sl (lock);
    comments.clear();
    ++commentsVersion;
}

void StreamEngine::sendChat (const juce::String& text)
{
    if (text.trim().isEmpty()) return;
    const juce::ScopedLock sl (lock);
    pendingChats.add (text.trim().substring (0, 500));
}

juce::String StreamEngine::connectUrl (const juce::String& serverUrl, const juce::String& room)
{
    // La sala va en la dirección (?room=) para que el servidor la enrute antes del saludo
    const auto ep = WebSocketClient::parse (serverUrl);
    if (! ep.valid) return serverUrl;

    juce::String url = ep.secure ? "wss://" : "ws://";
    url << ep.host;
    if ((ep.secure && ep.port != 443) || (! ep.secure && ep.port != 80))
        url << ":" << ep.port;
    url << ep.path << (ep.path.containsChar ('?') ? "&" : "?") << "room=" << juce::URL::addEscapeChars (room, true);
    return url;
}

juce::String StreamEngine::makeListenerUrl (const juce::String& serverUrl, const juce::String& room)
{
    const auto ep = WebSocketClient::parse (serverUrl);
    if (! ep.valid || room.isEmpty()) return {};

    juce::String url = ep.secure ? "https://" : "http://";
    url << ep.host;
    if ((ep.secure && ep.port != 443) || (! ep.secure && ep.port != 80))
        url << ":" << ep.port;
    return url + "/r/" + room;
}

//==============================================================================
void StreamEngine::run()
{
    while (! threadShouldExit())
    {
        Settings s;
        {
            const juce::ScopedLock sl (lock);
            s = settings;
        }

        const auto ep = WebSocketClient::parse (s.serverUrl);
        if (! ep.valid)
        {
            setStatus (Status::Error, T ("Configura la dirección del servidor en AJUSTES", "Set the server address in SETTINGS"));
            wait (1500);
            continue;
        }

        setStatus (Status::Connecting, T ("Conectando con ", "Connecting to ") + ep.host + juce::String::fromUTF8 ("…"));

        const auto url = connectUrl (s.serverUrl, s.room);
        auto ws = WebSocketClient::create (url);
        juce::String error;

        if (ws == nullptr || ! ws->connect (url, error))
        {
            setStatus (Status::Error, error.isNotEmpty() ? error : T ("No se pudo conectar", "Could not connect"));
            wait (2500);
            continue;
        }

        runSession (*ws, s);
        streaming = false;
        ws->close();
        listenerCount = 0;

        if (! threadShouldExit())
        {
            if (status.load() != Status::Error)
                setStatus (Status::Connecting, T ("Reconectando…", "Reconnecting…"));
            wait (1500);
        }
    }

    streaming = false;
}

void StreamEngine::runSession (WebSocketClient& ws, const Settings& s)
{
    currentQuality = quality.load();
    currentRate = sampleRate.load();
    resetCodec (currentQuality);

    auto hello = obj ({ { "t", "host" },
                        { "room", s.room },
                        { "key", s.roomKey },
                        { "pass", s.password },
                        { "name", s.studioName },
                        { "talkback", talkbackEnabled.load() },
                        { "client", "UnityLink " UNITYLINK_VERSION } });

    auto* o = hello.getDynamicObject();
    const auto fmt = juce::JSON::parse (formatJson());
    for (auto& p : fmt.getDynamicObject()->getProperties())
        if (p.name.toString() != "t") o->setProperty (p.name, p.value);

    if (! ws.sendText (juce::JSON::toString (hello, true)))
    {
        setStatus (Status::Error, T ("Se perdió la conexión", "Connection lost"));
        return;
    }

    // Espera la confirmación del servidor
    const auto deadline = juce::Time::getMillisecondCounter() + 8000;
    bool hosted = false;

    while (! hosted && ! threadShouldExit())
    {
        juce::StringArray in;
        std::vector<juce::MemoryBlock> bin;
        if (! ws.poll (in, bin))
        {
            setStatus (Status::Error, T ("El servidor cerró la conexión", "The server closed the connection"));
            return;
        }

        for (auto& m : in)
        {
            const auto v = juce::JSON::parse (m);
            const auto t = v["t"].toString();

            if (t == "hosted")
            {
                hosted = true;
                const juce::ScopedLock sl (lock);
                publicUrl = v["publicUrl"].toString();
                comments.clear();
                if (auto* hist = v["history"].getArray())
                    for (auto& h : *hist)
                        comments.push_back ({ h["from"].toString(), h["text"].toString(),
                                              (double) h["pos"], h["role"].toString() == "studio" });
                ++commentsVersion;
            }
            else if (t == "error")
            {
                const auto code = v["code"].toString();
                if (code == "room_closed")
                {
                    // La sala terminó hace más de 10 minutos: el plugin crea un link nuevo solo.
                    roomClosed = true;
                    setStatus (Status::Connecting, T ("Creando un link nuevo…", "Creating a new link…"));
                    wait (3000);
                    return;
                }
                setStatus (Status::Error,
                           code == "room_taken" ? T ("Esa sala ya está en uso. Pulsa NUEVA SALA.", "That room is already in use. Press NEW ROOM.")
                                                : T ("Error del servidor: ", "Server error: ") + v["msg"].toString());
                wait (3000);
                return;
            }
            else
            {
                handleMessage (m);
            }
        }

        if (juce::Time::getMillisecondCounter() > deadline)
        {
            setStatus (Status::Error, T ("El servidor no respondió", "The server did not respond"));
            return;
        }

        if (! hosted) wait (5);
    }

    discardBacklog();
    streaming = true;
    setStatus (Status::Live, T ("Transmitiendo en vivo", "Streaming live"));
    windowStart = juce::Time::getMillisecondCounter();
    bytesWindow = 0;

    while (! threadShouldExit())
    {
        juce::StringArray in;
        std::vector<juce::MemoryBlock> bin;
        if (! ws.poll (in, bin)) break;
        for (auto& m : in) handleMessage (m);
        for (auto& b : bin) handleTalkbackPacket (b);

        if (talkbackDirty.exchange (false))
        {
            auto tb = obj ({ { "t", "talkback" }, { "enabled", talkbackEnabled.load() } });
            if (! ws.sendText (juce::JSON::toString (tb, true))) break;
        }

        juce::StringArray chats;
        {
            const juce::ScopedLock sl (lock);
            chats.swapWith (pendingChats);
        }

        for (auto& c : chats)
        {
            const bool known = transportKnown.load();
            auto msg = obj ({ { "t", "chat" }, { "text", c },
                              { "pos", known ? juce::var (transportPos.load()) : juce::var (-1.0) } });
            if (! ws.sendText (juce::JSON::toString (msg, true))) break;
        }

        if (! processAudio (ws)) break;

        const auto now = juce::Time::getMillisecondCounter();
        if (now - windowStart >= 1000)
        {
            kbps = (double) bytesWindow * 8.0 / (double) (now - windowStart);
            bytesWindow = 0;
            windowStart = now;
        }

        wait (2);
    }

    // Si el hilo se detuvo a propósito (stop() / cierre del plugin o del DAW) y seguíamos en vivo,
    // avisamos al servidor para que cierre la sala con un mensaje de despedida (no una caída de red).
    // Aquí solo se llega después de haber estado en vivo. No se mira 'streaming':
    // stop() lo apaga antes, y por eso la despedida nunca salía.
    if (threadShouldExit())
    {
        auto bye = obj ({ { "t", "bye" } });
        ws.sendText (juce::JSON::toString (bye, true));
    }

    streaming = false;
    kbps = 0.0;
    {
        const juce::ScopedLock sl (lock);
        talker.clear();
    }
}

void StreamEngine::handleMessage (const juce::String& json)
{
    const auto v = juce::JSON::parse (json);
    const auto t = v["t"].toString();

    if (t == "listeners")
    {
        juce::StringArray names;
        if (auto* arr = v["names"].getArray())
            for (auto& n : *arr) names.add (n.toString());

        const juce::ScopedLock sl (lock);
        listenerNames = names;
        listenerCount = (int) v["n"];
    }
    else if (t == "talk")
    {
        const juce::ScopedLock sl (lock);
        talker = (bool) v["on"] ? v["from"].toString() : juce::String();
    }
    else if (t == "chat")
    {
        const juce::ScopedLock sl (lock);
        comments.push_back ({ v["from"].toString(), v["text"].toString(),
                              v["pos"].isVoid() ? -1.0 : (double) v["pos"],
                              v["role"].toString() == "studio" });
        if (comments.size() > 500) comments.erase (comments.begin());
        ++commentsVersion;
    }
}

//==============================================================================
juce::String StreamEngine::formatJson() const
{
    const bool lossless = currentQuality == losslessQuality;
    auto f = obj ({ { "t", "format" },
                    { "codec", lossless ? "pcm24" : "opus" },
                    { "sr", lossless ? (int) currentRate : kOpusRate },
                    { "ch", 2 },
                    { "kbps", lossless ? (int) (currentRate * 2 * 24 / 1000) : kBitrates[juce::jlimit (0, 2, currentQuality)] / 1000 } });
    return juce::JSON::toString (f, true);
}

void StreamEngine::destroyEncoder()
{
    if (encoder != nullptr)
    {
        opus_encoder_destroy (encoder);
        encoder = nullptr;
    }
}

void StreamEngine::resetCodec (int q)
{
    destroyEncoder();

    if (q != losslessQuality)
    {
        int err = 0;
        encoder = opus_encoder_create (kOpusRate, 2, OPUS_APPLICATION_AUDIO, &err);
        if (err != OPUS_OK) encoder = nullptr;

        if (encoder != nullptr)
        {
            opus_encoder_ctl (encoder, OPUS_SET_BITRATE (kBitrates[juce::jlimit (0, 2, q)]));
            opus_encoder_ctl (encoder, OPUS_SET_COMPLEXITY (9));
            opus_encoder_ctl (encoder, OPUS_SET_SIGNAL (OPUS_SIGNAL_MUSIC));
            opus_encoder_ctl (encoder, OPUS_SET_VBR (1));
            opus_encoder_ctl (encoder, OPUS_SET_VBR_CONSTRAINT (1));
        }
    }

    inL.clear(); inR.clear(); outL.clear(); outR.clear();
    batch.clear();
    batchCount = 0;
    interpL.reset();
    interpR.reset();
}

void StreamEngine::discardBacklog()
{
    const int ready = fifo.getNumReady();
    if (ready > 0) { const auto scope = fifo.read (ready); }
    inL.clear(); inR.clear(); outL.clear(); outR.clear();
}

bool StreamEngine::sendPacket (WebSocketClient& ws, int codec, int frameSamples, uint32_t rate,
                               const void* payload, size_t size)
{
    PacketHeader h;
    h.codec = (Codec) codec;
    h.channels = 2;
    h.playing = transportPlaying.load();
    h.frameSamples = (uint16_t) frameSamples;
    h.sampleRate = rate;
    h.positionMs = transportKnown.load() ? (int32_t) std::llround (transportPos.load() * 1000.0) : -1;
    h.seq = seq++;

    // Se agrupan kBatch paquetes en un mensaje 'UM' (menos mensajes = menos costo en el servidor)
    const size_t len = (size_t) kHeaderSize + size;
    if (batch.empty())
    {
        batch.reserve (4 + kBatch * (2 + len));
        batch.insert (batch.end(), { (uint8_t) 'U', (uint8_t) 'M', 0, 0 });
    }

    const size_t at = batch.size();
    batch.resize (at + 2 + len);
    batch[at] = (uint8_t) len;
    batch[at + 1] = (uint8_t) (len >> 8);
    h.write (batch.data() + at + 2);
    std::memcpy (batch.data() + at + 2 + kHeaderSize, payload, size);

    if (++batchCount >= kBatch)
        return flushBatch (ws);
    return true;
}

bool StreamEngine::flushBatch (WebSocketClient& ws)
{
    if (batchCount == 0) { batch.clear(); return true; }
    batch[2] = (uint8_t) batchCount;
    bytesWindow += batch.size();
    const bool ok = ws.sendBinary (batch.data(), batch.size());
    batch.clear();
    batchCount = 0;
    return ok;
}

bool StreamEngine::processAudio (WebSocketClient& ws)
{
    const int q = quality.load();
    const double srcRate = sampleRate.load();

    if (q != currentQuality || std::abs (srcRate - currentRate) > 0.5)
    {
        if (! flushBatch (ws)) return false;
        currentQuality = q;
        currentRate = srcRate;
        resetCodec (q);
        if (! ws.sendText (formatJson())) return false;
    }

    // Nunca acumular latencia: si el hilo se atrasó (> 250 ms), saltar al presente.
    int ready = fifo.getNumReady();
    const int maxBacklog = (int) (srcRate * 0.25);
    if (ready > maxBacklog)
    {
        const int drop = ready - (int) (srcRate * 0.03);
        { const auto scope = fifo.read (drop); }
        ready -= drop;
    }

    if (ready > 0)
    {
        const auto scope = fifo.read (ready);
        auto append = [this] (int start, int num)
        {
            if (num <= 0) return;
            const float* l = ring.getReadPointer (0, start);
            const float* r = ring.getReadPointer (1, start);
            inL.insert (inL.end(), l, l + num);
            inR.insert (inR.end(), r, r + num);
        };
        append (scope.startIndex1, scope.blockSize1);
        append (scope.startIndex2, scope.blockSize2);
    }

    if (q == losslessQuality)
    {
        const int frame = juce::jmax (1, (int) std::lround (srcRate / 100.0));

        while ((int) inL.size() >= frame)
        {
            pcm.resize ((size_t) frame * 6);
            uint8_t* p = pcm.data();

            for (int i = 0; i < frame; ++i)
            {
                for (const float v : { inL[(size_t) i], inR[(size_t) i] })
                {
                    const auto s = (int32_t) std::lrint (juce::jlimit (-1.0f, 1.0f, v) * 8388607.0f);
                    p[0] = (uint8_t) s;
                    p[1] = (uint8_t) (s >> 8);
                    p[2] = (uint8_t) (s >> 16);
                    p += 3;
                }
            }

            inL.erase (inL.begin(), inL.begin() + frame);
            inR.erase (inR.begin(), inR.begin() + frame);

            if (! sendPacket (ws, (int) Codec::Pcm24, frame, (uint32_t) std::lround (srcRate), pcm.data(), pcm.size()))
                return false;
        }
        return true;
    }

    if (encoder == nullptr) { inL.clear(); inR.clear(); return true; }

    // Remuestreo a 48 kHz (Opus)
    if (std::abs (srcRate - kOpusRate) < 0.5)
    {
        outL.insert (outL.end(), inL.begin(), inL.end());
        outR.insert (outR.end(), inR.begin(), inR.end());
        inL.clear();
        inR.clear();
    }
    else
    {
        const double ratio = srcRate / kOpusRate;
        const int numOut = (int) std::floor (((double) inL.size() - 8.0) / ratio);

        if (numOut > 0)
        {
            tmpL.resize ((size_t) numOut);
            tmpR.resize ((size_t) numOut);
            const int used = interpL.process (ratio, inL.data(), tmpL.data(), numOut);
            interpR.process (ratio, inR.data(), tmpR.data(), numOut);
            outL.insert (outL.end(), tmpL.begin(), tmpL.end());
            outR.insert (outR.end(), tmpR.begin(), tmpR.end());
            inL.erase (inL.begin(), inL.begin() + used);
            inR.erase (inR.begin(), inR.begin() + used);
        }
    }

    while ((int) outL.size() >= kOpusFrame)
    {
        for (int i = 0; i < kOpusFrame; ++i)
        {
            interleaved[(size_t) (2 * i)]     = outL[(size_t) i];
            interleaved[(size_t) (2 * i + 1)] = outR[(size_t) i];
        }

        outL.erase (outL.begin(), outL.begin() + kOpusFrame);
        outR.erase (outR.begin(), outR.begin() + kOpusFrame);

        const int bytes = opus_encode_float (encoder, interleaved.data(), kOpusFrame,
                                             opusBuffer, (opus_int32) sizeof (opusBuffer));
        if (bytes > 0 && ! sendPacket (ws, (int) Codec::Opus, kOpusFrame, kOpusRate, opusBuffer, (size_t) bytes))
            return false;
    }

    return true;
}

//==============================================================================
juce::String StreamEngine::getTalker() const
{
    const juce::ScopedLock sl (lock);
    return talker;
}

void StreamEngine::handleTalkbackPacket (const juce::MemoryBlock& data)
{
    const auto* p = static_cast<const uint8_t*> (data.getData());
    const size_t size = data.getSize();
    if (size <= (size_t) kHeaderSize || p[0] != 'U' || p[1] != 'L' || ! talkbackEnabled.load())
        return;

    const int codec = p[3];
    const int channels = juce::jmax (1, (int) p[4]);
    const uint32_t rate = (uint32_t) p[8] | ((uint32_t) p[9] << 8) | ((uint32_t) p[10] << 16) | ((uint32_t) p[11] << 24);
    const uint8_t* payload = p + kHeaderSize;
    const int payloadSize = (int) (size - (size_t) kHeaderSize);

    talkDecoded.clear();
    double srcRate = rate > 0 ? (double) rate : 48000.0;

    if (codec == (int) Codec::Opus)
    {
        if (talkDecoder == nullptr)
        {
            int err = 0;
            talkDecoder = opus_decoder_create (48000, 1, &err);
            if (err != OPUS_OK) { talkDecoder = nullptr; return; }
        }
        talkDecoded.resize (5760);
        const int n = opus_decode_float (talkDecoder, payload, payloadSize, talkDecoded.data(), 5760, 0);
        if (n <= 0) return;
        talkDecoded.resize ((size_t) n);
        srcRate = 48000.0;
    }
    else if (codec == (int) Codec::Pcm16)
    {
        const int frames = payloadSize / (2 * channels);
        talkDecoded.resize ((size_t) frames);
        for (int i = 0; i < frames; ++i)
        {
            const auto* s = payload + (size_t) i * 2 * (size_t) channels;
            talkDecoded[(size_t) i] = (float) (int16_t) (s[0] | (s[1] << 8)) / 32768.0f;
        }
    }
    else
        return;

    // Remuestreo a la frecuencia del DAW
    const double dawRate = sampleRate.load();
    talkIn.insert (talkIn.end(), talkDecoded.begin(), talkDecoded.end());
    talkOut.clear();

    if (std::abs (srcRate - dawRate) < 0.5)
    {
        talkOut.swap (talkIn);
        talkIn.clear();
    }
    else
    {
        const double ratio = srcRate / dawRate;
        const int numOut = (int) std::floor (((double) talkIn.size() - 8.0) / ratio);
        if (numOut > 0)
        {
            talkOut.resize ((size_t) numOut);
            const int used = talkInterp.process (ratio, talkIn.data(), talkOut.data(), numOut);
            talkIn.erase (talkIn.begin(), talkIn.begin() + used);
        }
    }

    if (talkOut.empty()) return;

    // Si se acumula retraso (> 400 ms), descartar lo viejo
    if (talkFifo.getNumReady() > (int) (dawRate * 0.4))
        talkPrimed = false;

    const auto scope = talkFifo.write ((int) talkOut.size());
    if (scope.blockSize1 > 0) std::copy (talkOut.begin(), talkOut.begin() + scope.blockSize1, talkRing.begin() + scope.startIndex1);
    if (scope.blockSize2 > 0) std::copy (talkOut.begin() + scope.blockSize1, talkOut.begin() + scope.blockSize1 + scope.blockSize2,
                                         talkRing.begin() + scope.startIndex2);
}

void StreamEngine::renderTalkback (float* const* channels, int numChannels, int numSamples) noexcept
{
    const int ready = talkFifo.getNumReady();
    const double sr = sampleRate.load (std::memory_order_relaxed);

    if (! talkbackEnabled.load (std::memory_order_relaxed) || ! streaming.load (std::memory_order_relaxed))
    {
        if (ready > 0) { const auto drop = talkFifo.read (ready); }
        talkPrimed = false;
        talkbackLevel.store (0.0f);
        return;
    }

    // Colchón de 60 ms antes de reproducir para absorber el jitter de internet
    if (! talkPrimed.load())
    {
        if (ready < (int) (sr * 0.06)) { talkbackLevel.store (talkbackLevel.load() * 0.9f); return; }
        if (ready > (int) (sr * 0.2)) { const auto drop = talkFifo.read (ready - (int) (sr * 0.06)); }
        talkPrimed = true;
    }

    const int n = juce::jmin (numSamples, talkFifo.getNumReady());
    if (n < numSamples) talkPrimed = false; // se vació: volver a llenar el colchón

    const float gain = talkbackGain.load (std::memory_order_relaxed);
    float peak = 0.0f;
    const auto scope = talkFifo.read (n);

    auto mix = [&] (int ringStart, int count, int outOffset)
    {
        for (int i = 0; i < count; ++i)
        {
            const float v = talkRing[(size_t) (ringStart + i)] * gain;
            peak = juce::jmax (peak, std::abs (v));
            for (int c = 0; c < numChannels; ++c)
                channels[c][outOffset + i] += v;
        }
    };
    mix (scope.startIndex1, scope.blockSize1, 0);
    mix (scope.startIndex2, scope.blockSize2, scope.blockSize1);

    talkbackLevel.store (juce::jmax (peak, talkbackLevel.load() * 0.9f));
}

} // namespace unitylink
