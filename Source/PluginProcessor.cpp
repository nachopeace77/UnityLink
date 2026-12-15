#include "PluginProcessor.h"
#include "PluginEditor.h"

using unitylink::U8;

UnityLinkProcessor::UnityLinkProcessor()
    : AudioProcessor (BusesProperties()
                          .withInput  ("Input",  juce::AudioChannelSet::stereo(), true)
                          .withOutput ("Output", juce::AudioChannelSet::stereo(), true))
{
    juce::PropertiesFile::Options o;
    o.applicationName = "UnityLink";
    o.filenameSuffix = ".settings";
    o.folderName = "Peace Audio Labs";
    o.osxLibrarySubFolder = "Application Support";
    appProps.setStorageParameters (o);

    if (auto* props = appProps.getUserSettings())
    {
        settings.serverUrl = props->getValue ("server", "");
        settings.studioName = props->getValue ("studio", "My Studio");
        settings.quality = props->getIntValue ("quality", 1);
        talkbackEnabled = props->getBoolValue ("talkback", true);
        languagePref = props->getValue ("lang", "auto");
        unitylink::setLanguagePreference (languagePref);
        talkbackGainDb = (float) props->getDoubleValue ("talkbackGain", 0.0);
    }

    engine.setTalkbackEnabled (talkbackEnabled);
    engine.setTalkbackGain (juce::Decibels::decibelsToGain (talkbackGainDb, -60.0f));

    settings.room = randomRoomCode();
    settings.roomKey = randomKey();
    startTimer (300);
}

UnityLinkProcessor::~UnityLinkProcessor()
{
    stopTimer();
    engine.stop();
}

void UnityLinkProcessor::timerCallback()
{
    if (engine.consumeRoomClosed())
    {
        newRoom();                       // código nuevo y vuelve a transmitir
        if (! engine.isActive()) goLive();
        roomRenewed = true;
    }
}

//==============================================================================
juce::String UnityLinkProcessor::randomRoomCode()
{
    static const char* alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    juce::Random r;
    juce::String code;
    for (int i = 0; i < 6; ++i) code << alphabet[r.nextInt (32)];
    return code;
}

juce::String UnityLinkProcessor::randomKey()
{
    juce::Random r;
    return juce::String::toHexString (r.nextInt64()) + juce::String::toHexString (r.nextInt64());
}

//==============================================================================
void UnityLinkProcessor::prepareToPlay (double sampleRate, int)
{
    engine.prepare (sampleRate);
}

bool UnityLinkProcessor::isBusesLayoutSupported (const BusesLayout& layouts) const
{
    const auto& out = layouts.getMainOutputChannelSet();
    if (out != juce::AudioChannelSet::mono() && out != juce::AudioChannelSet::stereo())
        return false;
    return layouts.getMainInputChannelSet() == out;
}

void UnityLinkProcessor::processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer&)
{
    juce::ScopedNoDenormals noDenormals;

    const int numIn = getTotalNumInputChannels();
    const int n = buffer.getNumSamples();

    for (int ch = numIn; ch < getTotalNumOutputChannels(); ++ch)
        buffer.clear (ch, 0, n);

    // Medidores
    for (int c = 0; c < 2; ++c)
    {
        const float level = numIn > 0 ? buffer.getMagnitude (juce::jmin (c, numIn - 1), 0, n) : 0.0f;
        if (level > peaks[c].load (std::memory_order_relaxed))
            peaks[c].store (level, std::memory_order_relaxed);
    }

    // Transporte del DAW (para los comentarios con marca de tiempo)
    bool playing = false, known = false;
    double seconds = 0.0;
    if (auto* ph = getPlayHead())
    {
        if (auto pos = ph->getPosition())
        {
            playing = pos->getIsPlaying();
            if (auto t = pos->getTimeInSeconds())
            {
                seconds = *t;
                known = true;
            }
        }
    }
    engine.setTransport (playing, seconds, known);

    // No transmitir durante exportaciones offline (bounce)
    if (! isNonRealtime() && numIn > 0)
        engine.pushAudio (buffer.getArrayOfReadPointers(), numIn, n);

    // Talkback: la voz del cliente se suma DESPUÉS de capturar el audio,
    // así suena en tus monitores pero nunca vuelve al cliente ni entra en un bounce offline.
    if (! isNonRealtime())
        engine.renderTalkback (buffer.getArrayOfWritePointers(), getTotalNumOutputChannels(), n);
}

void UnityLinkProcessor::decayPeaks() noexcept
{
    for (auto& p : peaks)
        p.store (p.load() * 0.82f);
}

//==============================================================================
void UnityLinkProcessor::toggleLive()
{
    if (engine.isActive()) stopLive();
    else                   goLive();
}

void UnityLinkProcessor::goLive()
{
    lastActiveMs = juce::Time::currentTimeMillis();
    engine.start (settings);
}

void UnityLinkProcessor::stopLive()
{
    if (engine.isActive()) lastActiveMs = juce::Time::currentTimeMillis();
    engine.stop();
}

void UnityLinkProcessor::newRoom()
{
    const bool live = engine.isActive();
    if (live) engine.stop();
    settings.room = randomRoomCode();
    settings.roomKey = randomKey();
    lastActiveMs = 0;
    engine.clearComments();
    if (live) goLive();
}

void UnityLinkProcessor::setQuality (int q)
{
    settings.quality = q;
    engine.setQuality (q);
    if (auto* props = appProps.getUserSettings())
        props->setValue ("quality", q);
}

void UnityLinkProcessor::setPassword (const juce::String& p)
{
    if (p == settings.password) return;
    settings.password = p;
    if (engine.isActive()) goLive(); // reinicia la sesión con la nueva contraseña
}

void UnityLinkProcessor::setLanguage (const juce::String& pref)
{
    languagePref = pref;
    unitylink::setLanguagePreference (pref);
    if (auto* props = appProps.getUserSettings())
    {
        props->setValue ("lang", pref);
        props->saveIfNeeded();
    }
}

void UnityLinkProcessor::setTalkbackEnabled (bool e)
{
    talkbackEnabled = e;
    engine.setTalkbackEnabled (e);
    if (auto* props = appProps.getUserSettings())
        props->setValue ("talkback", e);
}

void UnityLinkProcessor::setTalkbackGainDb (float db)
{
    talkbackGainDb = db;
    engine.setTalkbackGain (db <= -59.5f ? 0.0f : juce::Decibels::decibelsToGain (db));
    if (auto* props = appProps.getUserSettings())
        props->setValue ("talkbackGain", (double) db);
}

void UnityLinkProcessor::saveGlobalSettings (const juce::String& server, const juce::String& studioName)
{
    const bool changed = server != settings.serverUrl || studioName != settings.studioName;
    settings.serverUrl = server.trim();
    settings.studioName = studioName.trim().isEmpty() ? juce::String ("My Studio") : studioName.trim();

    if (auto* props = appProps.getUserSettings())
    {
        props->setValue ("server", settings.serverUrl);
        props->setValue ("studio", settings.studioName);
        props->saveIfNeeded();
    }

    if (changed && engine.isActive()) goLive();
}

juce::String UnityLinkProcessor::getListenerUrl() const
{
    if (engine.isActive())
        if (auto url = engine.getListenerUrl(); url.isNotEmpty())
            return url;
    return unitylink::StreamEngine::makeListenerUrl (settings.serverUrl, settings.room);
}

//==============================================================================
void UnityLinkProcessor::getStateInformation (juce::MemoryBlock& dest)
{
    juce::ValueTree state ("UnityLink");
    state.setProperty ("room", settings.room, nullptr);
    state.setProperty ("key", settings.roomKey, nullptr);
    state.setProperty ("pass", settings.password, nullptr);
    state.setProperty ("quality", settings.quality, nullptr);
    state.setProperty ("server", settings.serverUrl, nullptr);
    state.setProperty ("live", engine.isActive(), nullptr);
    const juce::int64 lastActive = engine.isActive() ? juce::Time::currentTimeMillis() : lastActiveMs;
    state.setProperty ("lastActive", juce::String (lastActive), nullptr);

    if (auto xml = state.createXml())
        copyXmlToBinary (*xml, dest);
}

void UnityLinkProcessor::setStateInformation (const void* data, int size)
{
    auto xml = getXmlFromBinary (data, size);
    if (xml == nullptr) return;

    const auto state = juce::ValueTree::fromXml (*xml);
    if (! state.isValid()) return;

    // Cada proyecto conserva su sala: el cliente siempre usa el mismo link.
    if (state.hasProperty ("room")) settings.room = state["room"].toString();
    if (state.hasProperty ("key"))  settings.roomKey = state["key"].toString();
    lastActiveMs = state["lastActive"].toString().getLargeIntValue();

    // Si esa sala terminó hace más de 10 minutos, su link ya no sirve: al abrir el
    // proyecto se crea uno nuevo, sin tener que pulsar NUEVA SALA.
    if (! engine.isActive() && lastActiveMs > 0
        && juce::Time::currentTimeMillis() - lastActiveMs > roomCloseMs)
    {
        settings.room = randomRoomCode();
        settings.roomKey = randomKey();
        lastActiveMs = 0;
    }
    settings.password = state["pass"].toString();
    settings.quality = juce::jlimit (0, unitylink::StreamEngine::numQualities - 1, (int) state.getProperty ("quality", 1));
    if (settings.serverUrl.isEmpty()) settings.serverUrl = state["server"].toString();
    engine.setQuality (settings.quality);

    if (engine.isActive()) goLive();
}

juce::AudioProcessorEditor* UnityLinkProcessor::createEditor()
{
    return new UnityLinkEditor (*this);
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter()
{
    return new UnityLinkProcessor();
}
