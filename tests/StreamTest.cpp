// Test de integración: simula un DAW que transmite un tono por UnityLink.
// Uso: UnityLinkStreamTest <url-servidor> <sala> <calidad 0-3> <segundos> [samplerate]
#include <juce_core/juce_core.h>
#include <juce_events/juce_events.h>
#include "StreamEngine.h"

int main (int argc, char** argv)
{
    juce::ScopedJuceInitialiser_GUI init;

    const juce::String server = argc > 1 ? argv[1] : "ws://127.0.0.1:8080";
    const juce::String room   = argc > 2 ? argv[2] : "TEST01";
    const int quality         = argc > 3 ? juce::String (argv[3]).getIntValue() : 1;
    const int seconds         = argc > 4 ? juce::String (argv[4]).getIntValue() : 5;
    const double sr           = argc > 5 ? juce::String (argv[5]).getDoubleValue() : 44100.0;

    unitylink::StreamEngine engine;
    engine.prepare (sr);

    unitylink::StreamEngine::Settings s;
    s.serverUrl = server;
    s.room = room;
    s.roomKey = "testkey";
    s.studioName = "Test Studio";
    s.quality = quality;
    engine.start (s);

    const int block = 256;
    juce::AudioBuffer<float> buf (2, block);
    double phase = 0.0, pos = 0.0;
    const auto start = juce::Time::getMillisecondCounterHiRes();
    double produced = 0.0;
    bool chatSent = false, wasLive = false;
    juce::AudioBuffer<float> talk (2, block);
    double talkEnergy = 0.0; long talkSamples = 0; float talkPeak = 0.0f;
    juce::String lastTalker;

    while (juce::Time::getMillisecondCounterHiRes() - start < seconds * 1000.0)
    {
        const double elapsed = (juce::Time::getMillisecondCounterHiRes() - start) / 1000.0;
        while (produced < elapsed * sr)
        {
            for (int i = 0; i < block; ++i)
            {
                const float v = 0.5f * (float) std::sin (phase);
                phase += 2.0 * juce::MathConstants<double>::pi * 440.0 / sr;
                buf.setSample (0, i, v);
                buf.setSample (1, i, v);
            }
            engine.setTransport (true, pos, true);
            engine.pushAudio (buf.getArrayOfReadPointers(), 2, block);
            talk.clear();
            engine.renderTalkback (talk.getArrayOfWritePointers(), 2, block);
            for (int i = 0; i < block; ++i)
            {
                const float v = talk.getSample (0, i);
                talkEnergy += (double) v * v;
                talkPeak = juce::jmax (talkPeak, std::abs (v));
                if (v != 0.0f) ++talkSamples;
            }
            pos += block / sr;
            produced += block;
        }

        if (engine.getStatus() == unitylink::StreamEngine::Status::Live) wasLive = true;

        if (! chatSent && engine.getStatus() == unitylink::StreamEngine::Status::Live && elapsed > 1.0)
        {
            engine.sendChat (juce::String::fromUTF8 ("Hola desde el estudio ñ"));
            chatSent = true;
        }

        if (engine.getTalker().isNotEmpty()) lastTalker = engine.getTalker();
        juce::Thread::sleep (3);
    }

    std::printf ("status=%d listeners=%d kbps=%.1f comments=%d msg=%s url=%s\n",
                 (int) engine.getStatus(), engine.getListenerCount(), engine.getKbps(),
                 (int) engine.getComments().size(), engine.getStatusMessage().toRawUTF8(),
                 engine.getListenerUrl().toRawUTF8());

    std::printf ("talkback: talker=%s samples=%ld peak=%.3f rms=%.4f\n", lastTalker.toRawUTF8(), talkSamples, talkPeak,
                 talkSamples > 0 ? std::sqrt (talkEnergy / (double) talkSamples) : 0.0);

    for (auto& c : engine.getComments())
        std::printf ("comment [%0.2f] %s: %s\n", c.positionSec, c.from.toRawUTF8(), c.text.toRawUTF8());

    engine.stop();
    std::printf (wasLive ? "RESULT: OK\n" : "RESULT: NUNCA ENTRO EN VIVO\n");
    return wasLive && engine.getStatus() == unitylink::StreamEngine::Status::Offline ? 0 : 1;
}
