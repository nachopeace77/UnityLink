#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_data_structures/juce_data_structures.h>
#include "StreamEngine.h"

class UnityLinkProcessor final : public juce::AudioProcessor
{
public:
    UnityLinkProcessor();
    ~UnityLinkProcessor() override;

    void prepareToPlay (double sampleRate, int samplesPerBlock) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported (const BusesLayout&) const override;
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    using AudioProcessor::processBlock;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return "UnityLink"; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 0.0; }

    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}

    void getStateInformation (juce::MemoryBlock&) override;
    void setStateInformation (const void*, int) override;

    // ------------------------------------------------------------------ UnityLink
    unitylink::StreamEngine engine;
    unitylink::StreamEngine::Settings settings;

    void toggleLive();
    void goLive();
    void stopLive();
    void newRoom();
    void setQuality (int q);
    void setPassword (const juce::String&);
    void setTalkbackEnabled (bool);
    void setLanguage (const juce::String& pref);   // "auto" | "es" | "en"
    juce::String languagePref { "auto" };
    void setTalkbackGainDb (float db);
    bool talkbackEnabled = true;
    float talkbackGainDb = 0.0f;
    void saveGlobalSettings (const juce::String& server, const juce::String& studioName);
    juce::String getListenerUrl() const;

    float getPeak (int channel) const noexcept { return peaks[juce::jlimit (0, 1, channel)].load(); }
    void decayPeaks() noexcept;

    static juce::String randomRoomCode();
    static juce::String randomKey();

private:
    juce::ApplicationProperties appProps;
    std::atomic<float> peaks[2] { { 0.0f }, { 0.0f } };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (UnityLinkProcessor)
};
