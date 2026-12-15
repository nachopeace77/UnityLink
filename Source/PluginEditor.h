#pragma once

#include "PluginProcessor.h"
#include "UnityLookAndFeel.h"
#include "UpdateChecker.h"

namespace unitylink
{
/** Boton circular GO LIVE con anillo animado. */
class LiveButton final : public juce::Component
{
public:
    enum class State { Off, Connecting, Live, Error };
    std::function<void()> onClick;

    void setState (State s) { if (s != state) { state = s; repaint(); } }
    void tick() { phase += 0.06f; if (state == State::Live || state == State::Connecting) repaint(); }

    void paint (juce::Graphics&) override;
    void mouseEnter (const juce::MouseEvent&) override { hover = true;  repaint(); }
    void mouseExit  (const juce::MouseEvent&) override { hover = false; repaint(); }
    void mouseDown  (const juce::MouseEvent&) override { pressed = true;  repaint(); }
    void mouseUp (const juce::MouseEvent& e) override
    {
        pressed = false;
        repaint();
        if (getLocalBounds().contains (e.getPosition()) && onClick) onClick();
    }

private:
    State state = State::Off;
    float phase = 0.0f;
    bool hover = false, pressed = false;
};

/** Medidor estereo horizontal. */
class StereoMeter final : public juce::Component
{
public:
    void setLevels (float l, float r);
    void paint (juce::Graphics&) override;
private:
    float levels[2] {}, holds[2] {};
};

/** Codigo QR del link de escucha. */
class QrView final : public juce::Component
{
public:
    void setText (const juce::String& t);
    void paint (juce::Graphics&) override;
private:
    juce::String text;
    std::vector<bool> modules;
    int size = 0;
};

/** Lista de comentarios del cliente con marca de tiempo. */
class CommentsList final : public juce::Component, private juce::ListBoxModel
{
public:
    CommentsList();
    void setComments (std::vector<StreamEngine::Comment> c);
    const std::vector<StreamEngine::Comment>& getComments() const { return comments; }
    void resized() override { list.setBounds (getLocalBounds()); }
    void paint (juce::Graphics&) override;

    static juce::String formatTime (double seconds);

private:
    int getNumRows() override { return (int) comments.size(); }
    void paintListBoxItem (int row, juce::Graphics&, int w, int h, bool selected) override;

    juce::ListBox list;
    std::vector<StreamEngine::Comment> comments;
};

/** Panel de ajustes (servidor y nombre del estudio). */
class SettingsPanel final : public juce::Component
{
public:
    SettingsPanel();
    std::function<void (juce::String server, juce::String name, juce::String lang)> onSave;
    std::function<void()> onClose;

    void open (const juce::String& server, const juce::String& name, const juce::String& lang);
    void applyLanguage();
    void paint (juce::Graphics&) override;
    void resized() override;
    void mouseUp (const juce::MouseEvent& e) override { if (! card.contains (e.getPosition()) && onClose) onClose(); }

private:
    juce::Rectangle<int> card;
    juce::TextEditor serverEditor, nameEditor;
    juce::ComboBox langBox;
    juce::TextButton saveButton { T ("GUARDAR", "SAVE") }, cancelButton { T ("CANCELAR", "CANCEL") };
};
} // namespace unitylink

//==============================================================================
class UnityLinkEditor final : public juce::AudioProcessorEditor, private juce::Timer
{
public:
    explicit UnityLinkEditor (UnityLinkProcessor&);
    ~UnityLinkEditor() override;

    void resized() override;

private:
    static constexpr int baseW = 980, baseH = 600;

    struct Root final : public juce::Component
    {
        explicit Root (UnityLinkEditor& e) : owner (e) {}
        void paint (juce::Graphics& g) override { owner.paintRoot (g); }
        void paintOverChildren (juce::Graphics& g) override { owner.paintToast (g); }
        UnityLinkEditor& owner;
    };

    void paintRoot (juce::Graphics&);
    void paintToast (juce::Graphics&);
    void layout();
    void timerCallback() override;
    void sendComment();
    void copyNotes();
    void showToast (const juce::String&);
    void applyLanguage();
    void openSettings();

    UnityLinkProcessor& proc;
    unitylink::UnityLookAndFeel lnf;
    Root root { *this };

    unitylink::LiveButton liveButton;
    unitylink::StereoMeter meter;
    unitylink::QrView qr;
    unitylink::CommentsList commentsList;
    unitylink::SettingsPanel settingsPanel;

    juce::ComboBox qualityBox;
    juce::Slider talkbackSlider { juce::Slider::LinearHorizontal, juce::Slider::NoTextBox };
    juce::TextButton talkbackButton;
    juce::TextEditor passwordEditor, chatEditor;
    juce::TextButton settingsButton { unitylink::T ("AJUSTES", "SETTINGS") },
                     copyLinkButton { unitylink::T ("COPIAR LINK", "COPY LINK") },
                     newRoomButton  { unitylink::T ("NUEVA SALA", "NEW ROOM") },
                     sendButton     { unitylink::T ("ENVIAR", "SEND") },
                     copyNotesButton{ unitylink::T ("COPIAR NOTAS", "COPY NOTES") },
                     clearButton    { unitylink::T ("LIMPIAR", "CLEAR") };

    // Aviso de version nueva disponible (no descarga nada: abre el link de
    // descarga en el navegador cuando se hace clic).
    unitylink::UpdateChecker updateChecker;
    juce::HyperlinkButton updateLink;

    juce::Rectangle<int> leftCard, midCard, rightCard, pillArea;
    juce::String statusText, statusDetail, linkText, toastText;
    unitylink::StreamEngine::Status lastStatus = unitylink::StreamEngine::Status::Offline;
    int lastCommentsVersion = -1, lastListeners = -1, toastFrames = 0;
    float pulse = 0.0f;
    float peakHoldDb = -100.0f;
    int peakHoldFrames = 0;
    juce::String talkerName;
    float talkLevel = 0.0f;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (UnityLinkEditor)
};
