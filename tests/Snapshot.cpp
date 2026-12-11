// Renderiza la interfaz del plugin a PNG (para revisar el diseño sin DAW).
// Uso: UnityLinkSnapshot salida.png [servidor] [segundos]
#include <juce_audio_processors/juce_audio_processors.h>
#include "PluginProcessor.h"


int main (int argc, char** argv)
{
    juce::ScopedJuceInitialiser_GUI init;
    std::unique_ptr<juce::AudioProcessor> p (createPluginFilter());
    auto* proc = dynamic_cast<UnityLinkProcessor*> (p.get());

    if (argc > 2)
    {
        proc->settings.serverUrl = argv[2];
        proc->settings.room = "K7Q2XM";
        proc->goLive();
    }

    p->prepareToPlay (48000.0, 512);
    std::unique_ptr<juce::AudioProcessorEditor> e (p->createEditor());

    const int secs = argc > 3 ? juce::String (argv[3]).getIntValue() : 0;
    const juce::String outName (argv[1]);

    struct Driver final : juce::Timer
    {
        juce::AudioProcessor& p; juce::AudioProcessorEditor& e; int ticks, n = 0; juce::String out;
        juce::AudioBuffer<float> buf { 2, 512 }; juce::MidiBuffer midi;
        Driver (juce::AudioProcessor& pp, juce::AudioProcessorEditor& ee, int t, juce::String o) : p (pp), e (ee), ticks (t), out (o) {}
        void timerCallback() override
        {
            for (int s = 0; s < 512; ++s)
            {
                const float v = 0.4f * std::sin ((float) (n * 512 + s) * 0.0576f);
                buf.setSample (0, s, v); buf.setSample (1, s, v * 0.7f);
            }
            p.processBlock (buf, midi);
            if (++n < ticks) return;
            stopTimer();
            auto img = e.createComponentSnapshot (e.getLocalBounds(), true, 1.0f);
            juce::File f (juce::File::getCurrentWorkingDirectory().getChildFile (out));
            f.deleteFile();
            { juce::FileOutputStream os (f); juce::PNGImageFormat().writeImageToStream (img, os); }
            juce::MessageManager::getInstance()->stopDispatchLoop();
        }
    } driver (*p, *e, juce::jmax (2, secs * 20), outName);

    driver.startTimer (50);
    juce::MessageManager::getInstance()->runDispatchLoop();
    e.reset();
    proc->stopLive();
    return 0;
}
