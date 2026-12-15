#pragma once

#include <juce_audio_basics/juce_audio_basics.h>
#include "WebSocketClient.h"
#include <atomic>
#include <vector>

struct OpusEncoder;
struct OpusDecoder;

namespace unitylink
{
/** Captura el audio del bus master, lo codifica (Opus o PCM 24-bit lossless)
    y lo envía en tiempo real al servidor UnityLink desde un hilo propio.
    El hilo de audio nunca bloquea: solo escribe en un FIFO sin locks. */
class StreamEngine : private juce::Thread
{
public:
    enum class Status { Offline, Connecting, Live, Error };

    struct Settings
    {
        juce::String serverUrl, room, roomKey, password, studioName;
        int quality = 1;
    };

    struct Comment
    {
        juce::String from, text;
        double positionSec = -1.0;
        bool fromStudio = false;
    };

    enum { numQualities = 4, losslessQuality = 3 };
    static juce::StringArray qualityNames();

    StreamEngine();
    ~StreamEngine() override;

    // Hilo de audio ------------------------------------------------------------
    void prepare (double sampleRate);
    void pushAudio (const float* const* channels, int numChannels, int numSamples) noexcept;
    void setTransport (bool playing, double positionSeconds, bool positionKnown) noexcept;

    /** Mezcla la voz del cliente (talkback) en la salida de monitoreo.
        Llamar DESPUÉS de pushAudio para que el cliente no se escuche a sí mismo. */
    void renderTalkback (float* const* channels, int numChannels, int numSamples) noexcept;

    // Hilo de mensajes ----------------------------------------------------------
    void start (const Settings&);
    void stop();
    bool isActive() const noexcept { return active.load(); }
    // true una sola vez cuando el servidor avisa que la sala ya terminó (pasaron 10 min).
    bool consumeRoomClosed() noexcept { return roomClosed.exchange (false); }
    void setQuality (int q) noexcept { quality.store (juce::jlimit (0, numQualities - 1, q)); }

    // Talkback --------------------------------------------------------------------
    void setTalkbackEnabled (bool e) noexcept { talkbackEnabled.store (e); talkbackDirty.store (true); }
    void setTalkbackGain (float g) noexcept   { talkbackGain.store (g); }
    bool isTalkbackEnabled() const noexcept   { return talkbackEnabled.load(); }
    juce::String getTalker() const;            // vacío si nadie habla
    float getTalkbackLevel() const noexcept    { return talkbackLevel.load(); }

    Status getStatus() const noexcept { return status.load(); }
    juce::String getStatusMessage() const;
    int getListenerCount() const noexcept { return listenerCount.load(); }
    juce::StringArray getListenerNames() const;
    juce::String getListenerUrl() const;
    double getKbps() const noexcept { return kbps.load(); }

    std::vector<Comment> getComments() const;
    int getCommentsVersion() const noexcept { return commentsVersion.load(); }
    void clearComments();
    void sendChat (const juce::String& text);

    static juce::String makeListenerUrl (const juce::String& serverUrl, const juce::String& room);

private:
    void run() override;
    void runSession (WebSocketClient&, const Settings&);
    void handleMessage (const juce::String& json);
    void handleTalkbackPacket (const juce::MemoryBlock& data);
    bool processAudio (WebSocketClient&);
    bool sendPacket (WebSocketClient&, int codec, int frameSamples, uint32_t rate, const void* payload, size_t size);
    bool flushBatch (WebSocketClient&);
    static juce::String connectUrl (const juce::String& serverUrl, const juce::String& room);
    juce::String formatJson() const;
    void resetCodec (int q);
    void destroyEncoder();
    void setStatus (Status, const juce::String& message = {});
    void discardBacklog();

    // Audio --------------------------------------------------------------------
    juce::AbstractFifo fifo;
    juce::AudioBuffer<float> ring;
    std::atomic<double> sampleRate { 48000.0 };
    std::atomic<bool> streaming { false }, active { false };
    std::atomic<bool> transportPlaying { false }, transportKnown { false };
    std::atomic<double> transportPos { 0.0 };
    std::atomic<int> quality { 1 };

    // Codificación (solo hilo de red) ------------------------------------------
    OpusEncoder* encoder = nullptr;
    juce::LagrangeInterpolator interpL, interpR;
    std::vector<float> inL, inR, outL, outR, tmpL, tmpR, interleaved;
    std::vector<uint8_t> packet, pcm, batch;
    int batchCount = 0;
    static constexpr int kBatch = 4; // 4 paquetes de 10 ms por mensaje = 40 ms
    uint8_t opusBuffer[4000];
    int currentQuality = -1;
    double currentRate = 0.0;
    uint32_t seq = 0;
    uint64_t bytesWindow = 0;
    juce::uint32 windowStart = 0;

    // Talkback ---------------------------------------------------------------
    static constexpr int kTalkRing = 1 << 16;
    juce::AbstractFifo talkFifo { kTalkRing };
    std::vector<float> talkRing = std::vector<float> ((size_t) kTalkRing, 0.0f);
    OpusDecoder* talkDecoder = nullptr;
    juce::LagrangeInterpolator talkInterp;
    std::vector<float> talkIn, talkOut, talkDecoded;
    std::atomic<bool> talkbackEnabled { true }, talkbackDirty { true }, talkPrimed { false };
    std::atomic<float> talkbackGain { 1.0f }, talkbackLevel { 0.0f };
    juce::String talker;

    // Estado compartido ---------------------------------------------------------
    mutable juce::CriticalSection lock;
    Settings settings;
    juce::String statusMessage, publicUrl;
    juce::StringArray listenerNames, pendingChats;
    std::vector<Comment> comments;
    std::atomic<Status> status { Status::Offline };
    std::atomic<bool> roomClosed { false };
    std::atomic<int> listenerCount { 0 }, commentsVersion { 0 };
    std::atomic<double> kbps { 0.0 };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (StreamEngine)
};
} // namespace unitylink
