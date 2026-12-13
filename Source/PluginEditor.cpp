#include "PluginEditor.h"
#include <qrcodegen.hpp>

using namespace unitylink;

namespace
{
void drawLabel (juce::Graphics& g, const juce::String& text, int x, int y, int w, juce::Colour c = Palette::dim)
{
    g.setColour (c);
    g.setFont (Fonts::get (Fonts::SemiBold, 11.5f, 0.16f));
    g.drawText (text, x, y, w, 14, juce::Justification::centredLeft);
}

void drawCard (juce::Graphics& g, juce::Rectangle<int> r)
{
    auto f = r.toFloat();
    g.setGradientFill (juce::ColourGradient (Palette::card.brighter (0.04f), f.getX(), f.getY(),
                                             Palette::card.darker (0.25f), f.getX(), f.getBottom(), false));
    g.fillRoundedRectangle (f, 16.0f);
    g.setColour (Palette::cardEdge);
    g.drawRoundedRectangle (f.reduced (0.5f), 16.0f, 1.0f);

    // filo superior luminoso
    juce::ColourGradient edge (Palette::blue.withAlpha (0.0f), f.getX() + 16, 0, Palette::mint.withAlpha (0.0f), f.getRight() - 16, 0, false);
    edge.addColour (0.5, Palette::cyan.withAlpha (0.45f));
    g.setGradientFill (edge);
    g.fillRect (juce::Rectangle<float> (f.getX() + 16, f.getY(), f.getWidth() - 32, 1.0f));
}
} // namespace

//==============================================================================
void LiveButton::paint (juce::Graphics& g)
{
    auto bounds = getLocalBounds().toFloat();
    const float r = juce::jmin (bounds.getWidth(), bounds.getHeight()) * 0.5f - 14.0f;
    const auto c = bounds.getCentre();
    auto circle = juce::Rectangle<float> (c.x - r, c.y - r, r * 2, r * 2);

    if (pressed)
        g.addTransform (juce::AffineTransform::scale (0.97f, 0.97f, c.x, c.y));

    const bool live = state == State::Live;
    const bool connecting = state == State::Connecting;
    const bool error = state == State::Error;

    // halo
    if (live)
    {
        const float breathe = 0.55f + 0.45f * std::sin (phase * 2.0f);
        for (int i = 0; i < 7; ++i)
        {
            g.setColour (Palette::mint.withAlpha (0.045f * (float) (7 - i) * breathe));
            g.drawEllipse (circle.expanded (2.0f + (float) i * 2.0f), 2.0f);
        }
    }
    else if (hover)
    {
        for (int i = 0; i < 4; ++i)
        {
            g.setColour (Palette::cyan.withAlpha (0.04f * (float) (4 - i)));
            g.drawEllipse (circle.expanded (2.0f + (float) i * 2.0f), 2.0f);
        }
    }

    // cuerpo
    g.setGradientFill (juce::ColourGradient (Palette::bg2.brighter (0.12f), c.x, c.y - r,
                                             Palette::bg, c.x, c.y + r, false));
    g.fillEllipse (circle);

    if (live)
    {
        juce::ColourGradient inner (Palette::mint.withAlpha (0.16f), c.x, c.y, Palette::mint.withAlpha (0.0f), c.x + r, c.y, true);
        g.setGradientFill (inner);
        g.fillEllipse (circle);
    }

    // anillo
    juce::ColourGradient ring (Palette::blue, circle.getX(), circle.getBottom(), Palette::mint, circle.getRight(), circle.getY(), false);

    if (connecting)
    {
        g.setColour (Palette::faint);
        g.drawEllipse (circle, 3.0f);
        juce::Path arc;
        arc.addCentredArc (c.x, c.y, r, r, 0.0f, phase * 2.4f, phase * 2.4f + 2.2f, true);
        g.setGradientFill (ring);
        g.strokePath (arc, juce::PathStrokeType (4.0f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));
    }
    else if (error)
    {
        g.setColour (Palette::danger.withAlpha (hover ? 1.0f : 0.8f));
        g.drawEllipse (circle, 3.0f);
    }
    else
    {
        g.setGradientFill (ring);
        g.setOpacity (live ? 1.0f : (hover ? 1.0f : 0.85f));
        g.drawEllipse (circle, live ? 5.0f : 3.0f);
        g.setOpacity (1.0f);
    }

    // icono de onda
    drawWave (g, juce::Rectangle<float> (c.x - 30.0f, c.y - r * 0.52f, 60.0f, 28.0f), 4.5f,
              live ? 1.0f : (error ? 0.4f : 0.8f));

    // texto
    juce::String title, sub;
    switch (state)
    {
        case State::Off:        title = "GO LIVE";        sub = T ("clic para transmitir", "click to broadcast"); break;
        case State::Connecting: title = T ("CONECTANDO", "CONNECTING"); sub = T ("clic para cancelar", "click to cancel");   break;
        case State::Live:       title = T ("EN VIVO", "LIVE");    sub = T ("clic para detener", "click to stop");    break;
        case State::Error:      title = T ("REINTENTANDO", "RETRYING"); sub = T ("clic para detener", "click to stop");  break;
    }

    g.setColour (live ? Palette::mint : Palette::text);
    g.setFont (Fonts::get (Fonts::SemiBold, 25.0f, 0.12f));
    g.drawText (title, circle.withY (c.y - 6.0f).withHeight (30.0f), juce::Justification::centred);

    g.setColour (Palette::dim);
    g.setFont (Fonts::get (Fonts::Medium, 12.5f, 0.04f));
    g.drawText (sub, circle.withY (c.y + 26.0f).withHeight (18.0f), juce::Justification::centred);
}

//==============================================================================
void StereoMeter::setLevels (float l, float r)
{
    const float in[2] = { l, r };
    bool changed = false;
    for (int i = 0; i < 2; ++i)
    {
        const float db = juce::Decibels::gainToDecibels (in[i], -60.0f);
        const float norm = juce::jlimit (0.0f, 1.0f, juce::jmap (db, -60.0f, 0.0f, 0.0f, 1.0f));
        if (std::abs (norm - levels[i]) > 0.002f) changed = true;
        levels[i] = norm;
        holds[i] = norm > holds[i] ? norm : juce::jmax (0.0f, holds[i] - 0.006f);
    }
    if (changed || holds[0] > 0 || holds[1] > 0) repaint();
}

void StereoMeter::paint (juce::Graphics& g)
{
    auto area = getLocalBounds().toFloat();
    const float h = (area.getHeight() - 6.0f) * 0.5f;

    for (int i = 0; i < 2; ++i)
    {
        auto bar = juce::Rectangle<float> (area.getX(), area.getY() + (float) i * (h + 6.0f), area.getWidth(), h);
        g.setColour (Palette::bg2);
        g.fillRoundedRectangle (bar, h * 0.5f);

        juce::ColourGradient grad (Palette::blue, bar.getX(), 0, Palette::danger, bar.getRight(), 0, false);
        grad.addColour (0.70, Palette::mint);
        grad.addColour (0.90, Palette::amber);
        g.setGradientFill (grad);
        g.fillRoundedRectangle (bar.withWidth (juce::jmax (h, bar.getWidth() * levels[i])), h * 0.5f);

        g.setColour (Palette::text.withAlpha (0.8f));
        g.fillRect (juce::Rectangle<float> (bar.getX() + bar.getWidth() * holds[i] - 1.5f, bar.getY(), 2.0f, h));
    }
}

//==============================================================================
void QrView::setText (const juce::String& t)
{
    if (t == text) return;
    text = t;
    modules.clear();
    size = 0;

    if (text.isNotEmpty())
    {
        try
        {
            const auto qrCode = qrcodegen::QrCode::encodeText (text.toRawUTF8(), qrcodegen::QrCode::Ecc::MEDIUM);
            size = qrCode.getSize();
            modules.resize ((size_t) (size * size));
            for (int y = 0; y < size; ++y)
                for (int x = 0; x < size; ++x)
                    modules[(size_t) (y * size + x)] = qrCode.getModule (x, y);
        }
        catch (...) { size = 0; }
    }
    repaint();
}

void QrView::paint (juce::Graphics& g)
{
    auto r = getLocalBounds().toFloat();

    if (size == 0)
    {
        g.setColour (Palette::bg2);
        g.fillRoundedRectangle (r, 14.0f);
        g.setColour (Palette::faint);
        g.drawRoundedRectangle (r.reduced (0.5f), 14.0f, 1.0f);
        g.setColour (Palette::dim);
        g.setFont (Fonts::get (Fonts::Medium, 13.0f));
        g.drawFittedText (T ("Configura tu servidor\nen AJUSTES", "Set up your server\nin SETTINGS"), getLocalBounds(), juce::Justification::centred, 3);
        return;
    }

    g.setColour (juce::Colours::white);
    g.fillRoundedRectangle (r, 14.0f);

    const float margin = 12.0f;
    const float cell = (r.getWidth() - margin * 2.0f) / (float) size;
    g.setColour (Palette::bg);

    for (int y = 0; y < size; ++y)
        for (int x = 0; x < size; ++x)
            if (modules[(size_t) (y * size + x)])
                g.fillRect (juce::Rectangle<float> (r.getX() + margin + (float) x * cell,
                                                    r.getY() + margin + (float) y * cell,
                                                    cell + 0.35f, cell + 0.35f));
}

//==============================================================================
CommentsList::CommentsList()
{
    list.setModel (this);
    list.setRowHeight (62);
    list.setOutlineThickness (0);
    list.setColour (juce::ListBox::backgroundColourId, juce::Colours::transparentBlack);
    addAndMakeVisible (list);
}

void CommentsList::setComments (std::vector<StreamEngine::Comment> c)
{
    const bool grew = c.size() > comments.size();
    comments = std::move (c);
    list.updateContent();
    list.repaint();
    if (grew) list.scrollToEnsureRowIsOnscreen ((int) comments.size() - 1);
    repaint();
}

juce::String CommentsList::formatTime (double s)
{
    if (s < 0) return "--:--";
    const int total = (int) s;
    return juce::String::formatted ("%02d:%02d", total / 60, total % 60);
}

void CommentsList::paint (juce::Graphics& g)
{
    if (! comments.empty()) return;

    auto r = getLocalBounds().reduced (24);
    drawWave (g, r.removeFromTop (r.getHeight() / 2).withSizeKeepingCentre (70, 30).toFloat().translated (0, 10), 4.0f, 0.25f);
    g.setColour (Palette::dim);
    g.setFont (Fonts::get (Fonts::Medium, 13.5f));
    g.drawFittedText (T ("Aquí llegan los comentarios de tu cliente con el minuto exacto de la canción.", "Your client's comments land here, stamped with the exact time in the song."),
                      r.withTrimmedTop (8).removeFromTop (60), juce::Justification::centredTop, 3);
}

void CommentsList::paintListBoxItem (int row, juce::Graphics& g, int w, int h, bool)
{
    if (row < 0 || row >= (int) comments.size()) return;
    const auto& c = comments[(size_t) row];

    auto r = juce::Rectangle<float> (0, 0, (float) w, (float) h).reduced (2.0f, 3.0f);
    g.setColour (c.fromStudio ? Palette::blue.withAlpha (0.08f) : Palette::bg2);
    g.fillRoundedRectangle (r, 10.0f);

    auto inner = r.reduced (10.0f, 7.0f);
    auto top = inner.removeFromTop (18.0f);

    // chip de tiempo
    const auto time = formatTime (c.positionSec);
    auto chip = top.removeFromLeft (50.0f);
    g.setColour (Palette::mint.withAlpha (c.positionSec >= 0 ? 0.16f : 0.06f));
    g.fillRoundedRectangle (chip, 6.0f);
    g.setColour (c.positionSec >= 0 ? Palette::mint : Palette::dim);
    g.setFont (Fonts::get (Fonts::SemiBold, 12.5f, 0.04f));
    g.drawText (time, chip, juce::Justification::centred);

    top.removeFromLeft (8.0f);
    g.setColour (c.fromStudio ? Palette::blue : Palette::text);
    g.setFont (Fonts::get (Fonts::SemiBold, 13.5f));
    g.drawText (c.fromStudio ? T ("Estudio", "Studio") : c.from, top, juce::Justification::centredLeft, true);

    g.setColour (Palette::text.withAlpha (0.78f));
    g.setFont (Fonts::get (Fonts::Medium, 13.0f));
    g.drawFittedText (c.text, inner.withTrimmedTop (3.0f).toNearestInt(), juce::Justification::topLeft, 2, 0.9f);
}

//==============================================================================
SettingsPanel::SettingsPanel()
{
    for (auto* e : { &serverEditor, &nameEditor })
    {
        e->setFont (Fonts::get (Fonts::Medium, 15.0f));
        e->setIndents (12, 0);
        e->setJustification (juce::Justification::centredLeft);
        addAndMakeVisible (e);
    }

    serverEditor.setTextToShowWhenEmpty ("wss://link.tudominio.com", Palette::faint);
    nameEditor.setTextToShowWhenEmpty ("Nacho Peace Studio", Palette::faint);

    langBox.addItem ("Auto", 1);
    langBox.addItem (juce::String::fromUTF8 ("Español"), 2);
    langBox.addItem ("English", 3);
    addAndMakeVisible (langBox);

    saveButton.getProperties().set ("accent", true);
    saveButton.onClick = [this]
    {
        const int id = langBox.getSelectedId();
        if (onSave) onSave (serverEditor.getText(), nameEditor.getText(), id == 2 ? "es" : id == 3 ? "en" : "auto");
    };
    cancelButton.onClick = [this] { if (onClose) onClose(); };
    serverEditor.onReturnKey = saveButton.onClick;
    nameEditor.onReturnKey = saveButton.onClick;
    addAndMakeVisible (saveButton);
    addAndMakeVisible (cancelButton);
}

void SettingsPanel::applyLanguage()
{
    saveButton.setButtonText (T ("GUARDAR", "SAVE"));
    cancelButton.setButtonText (T ("CANCELAR", "CANCEL"));
    repaint();
}

void SettingsPanel::open (const juce::String& server, const juce::String& name, const juce::String& lang)
{
    serverEditor.setText (server, false);
    nameEditor.setText (name, false);
    langBox.setSelectedId (lang == "es" ? 2 : lang == "en" ? 3 : 1, juce::dontSendNotification);
    applyLanguage();
    setVisible (true);
    toFront (true);
    serverEditor.grabKeyboardFocus();
}

void SettingsPanel::resized()
{
    card = getLocalBounds().withSizeKeepingCentre (580, 444);
    auto r = card.reduced (32);
    r.removeFromTop (70);
    r.removeFromTop (20);
    serverEditor.setBounds (r.removeFromTop (38));
    r.removeFromTop (44);
    r.removeFromTop (20);
    nameEditor.setBounds (r.removeFromTop (38));
    r.removeFromTop (18);
    r.removeFromTop (20);
    langBox.setBounds (r.removeFromTop (36).removeFromLeft (220));
    auto buttons = r.removeFromBottom (38);
    saveButton.setBounds (buttons.removeFromRight (150));
    buttons.removeFromRight (10);
    cancelButton.setBounds (buttons.removeFromRight (130));
}

void SettingsPanel::paint (juce::Graphics& g)
{
    g.fillAll (Palette::bg.withAlpha (0.82f));
    drawCard (g, card);

    auto r = card.reduced (32);
    g.setColour (Palette::text);
    g.setFont (Fonts::get (Fonts::SemiBold, 22.0f, 0.06f));
    g.drawText (T ("AJUSTES", "SETTINGS"), r.removeFromTop (28), juce::Justification::centredLeft);
    g.setColour (Palette::dim);
    g.setFont (Fonts::get (Fonts::Medium, 13.5f));
    g.drawText (T ("Se guardan para todas las sesiones y proyectos.", "Saved for every session and project."), r.removeFromTop (22), juce::Justification::centredLeft);
    r.removeFromTop (20);

    drawLabel (g, T ("SERVIDOR UNITYLINK", "UNITYLINK SERVER"), r.getX(), r.getY(), r.getWidth());
    r.removeFromTop (20 + 38 + 6);
    g.setColour (Palette::dim);
    g.setFont (Fonts::get (Fonts::Light, 12.5f));
    g.drawText (T ("wss://tu-servidor.com  ·  ws://192.168.0.10:8080 para red local", "wss://your-server.com  ·  ws://192.168.0.10:8080 for a local network"), r.removeFromTop (18), juce::Justification::centredLeft);
    r.removeFromTop (20);
    drawLabel (g, T ("NOMBRE DEL ESTUDIO (lo ve tu cliente)", "STUDIO NAME (your client sees it)"), r.getX(), r.getY(), r.getWidth());
    r.removeFromTop (20 + 38 + 18);
    drawLabel (g, T ("IDIOMA  ·  LANGUAGE", "LANGUAGE  ·  IDIOMA"), r.getX(), r.getY(), r.getWidth());

    {
        auto footR = card.reduced (32).removeFromBottom (38).withTrimmedRight (300);
        const juce::String prefix = "PEACE AUDIO LABS  " + juce::String::fromUTF8 ("·") + "  ";
        auto prefixFont = Fonts::get (Fonts::Medium, 11.5f, 0.12f);
        const float prefixW = juce::GlyphArrangement::getStringWidth (prefixFont, prefix);

        g.setColour (Palette::dim);
        g.setFont (prefixFont);
        g.drawText (prefix, footR, juce::Justification::centredLeft);

        auto sigR = footR.withTrimmedLeft ((int) prefixW);
        auto sigFont = Fonts::script (17.0f);
        juce::ColourGradient sigGrad (juce::Colours::white, (float) sigR.getX(), (float) sigR.getCentreY(),
                                      Palette::blue, (float) sigR.getX() + 90.0f, (float) sigR.getCentreY(), false);
        sigGrad.addColour (0.35, juce::Colour (0xffd6fbf3));
        sigGrad.addColour (0.72, Palette::mint);
        g.setGradientFill (sigGrad);
        g.setFont (sigFont);
        g.drawText ("Nacho Peace", sigR, juce::Justification::centredLeft);
    }
}

//==============================================================================
UnityLinkEditor::UnityLinkEditor (UnityLinkProcessor& p)
    : AudioProcessorEditor (p), proc (p)
{
    setLookAndFeel (&lnf);
    addAndMakeVisible (root);

    for (auto* c : std::initializer_list<juce::Component*> { &liveButton, &meter, &qr, &commentsList, &qualityBox,
                                                              &passwordEditor, &chatEditor, &settingsButton, &copyLinkButton,
                                                              &newRoomButton, &sendButton, &copyNotesButton, &clearButton,
                                                              &talkbackSlider, &talkbackButton })
        root.addAndMakeVisible (c);

    root.addChildComponent (settingsPanel);

    // Aviso de version nueva disponible: no hace nada por su cuenta, solo abre
    // el link de descarga en el navegador del sistema cuando se hace clic.
    root.addChildComponent (updateLink);
    updateLink.setJustificationType (juce::Justification::centredLeft);
    updateLink.setFont (Fonts::get (Fonts::SemiBold, 12.0f, 0.03f), false, juce::Justification::centredLeft);
    updateLink.setColour (juce::HyperlinkButton::textColourId, Palette::mint);
    updateChecker.checkAsync ([this] (juce::String newVersion, juce::String downloadUrl)
    {
        updateLink.setButtonText (T ("Version ", "Version ") + newVersion + T (" disponible — clic para descargar", " available — click to download"));
        updateLink.setURL (juce::URL (downloadUrl));
        updateLink.setVisible (true);
    });

    liveButton.onClick = [this]
    {
        if (proc.settings.serverUrl.isEmpty())
        {
            openSettings();
            return;
        }
        proc.toggleLive();
    };


    qualityBox.onChange = [this] { proc.setQuality (qualityBox.getSelectedItemIndex()); };

    for (auto* e : { &passwordEditor, &chatEditor })
    {
        e->setFont (Fonts::get (Fonts::Medium, 15.0f));
        e->setIndents (12, 0);
        e->setJustification (juce::Justification::centredLeft);
    }

    passwordEditor.setPasswordCharacter ((juce::juce_wchar) 0x2022);
    passwordEditor.setText (proc.settings.password, false);

    passwordEditor.onReturnKey = [this] { proc.setPassword (passwordEditor.getText()); root.grabKeyboardFocus(); };
    passwordEditor.onFocusLost = [this] { proc.setPassword (passwordEditor.getText()); };


    chatEditor.onReturnKey = [this] { sendComment(); };
    sendButton.onClick = [this] { sendComment(); };

    copyLinkButton.getProperties().set ("accent", true);
    copyLinkButton.onClick = [this]
    {
        const auto url = proc.getListenerUrl();
        if (url.isEmpty()) { openSettings(); return; }
        juce::SystemClipboard::copyTextToClipboard (url);
        showToast (T ("Link copiado. Envíalo a tu cliente por WhatsApp o email.", "Link copied. Send it to your client by WhatsApp or email."));
    };

    newRoomButton.onClick = [this]
    {
        proc.newRoom();
        showToast (T ("Nueva sala creada. El link anterior ya no funciona.", "New room created. The previous link no longer works."));
    };

    settingsButton.onClick = [this] { openSettings(); };
    settingsPanel.onSave = [this] (juce::String server, juce::String name, juce::String lang)
    {
        proc.saveGlobalSettings (server, name);
        proc.setLanguage (lang);
        applyLanguage();
        settingsPanel.setVisible (false);
        showToast (T ("Ajustes guardados", "Settings saved"));
    };
    settingsPanel.onClose = [this] { settingsPanel.setVisible (false); };

    talkbackSlider.setRange (-60.0, 12.0, 0.5);
    talkbackSlider.setValue (proc.talkbackGainDb, juce::dontSendNotification);
    talkbackSlider.setDoubleClickReturnValue (true, 0.0);
    talkbackSlider.onValueChange = [this] { proc.setTalkbackGainDb ((float) talkbackSlider.getValue()); root.repaint (rightCard); };

    auto updateTalkbackButton = [this]
    {
        talkbackButton.setButtonText (proc.talkbackEnabled ? T ("ACTIVO", "ON") : T ("APAGADO", "OFF"));
        talkbackButton.getProperties().set ("accent", proc.talkbackEnabled);
        talkbackSlider.setEnabled (proc.talkbackEnabled);
        talkbackButton.repaint();
    };
    updateTalkbackButton();
    talkbackButton.onClick = [this, updateTalkbackButton]
    {
        proc.setTalkbackEnabled (! proc.talkbackEnabled);
        updateTalkbackButton();
        showToast (proc.talkbackEnabled ? T ("Talkback activado: tu cliente puede hablarte", "Talkback on: your client can talk to you")
                                        : T ("Talkback apagado: el cliente no puede hablarte", "Talkback off: your client can't talk to you"));
    };

    copyNotesButton.onClick = [this] { copyNotes(); };
    clearButton.onClick = [this] { proc.engine.clearComments(); };

    applyLanguage();

    setResizable (true, true);
    setResizeLimits ((int) (baseW * 0.7), (int) (baseH * 0.7), (int) (baseW * 1.8), (int) (baseH * 1.8));
    if (auto* c = getConstrainer()) c->setFixedAspectRatio ((double) baseW / (double) baseH);
    setSize (baseW, baseH);

    if (proc.settings.serverUrl.isEmpty())
        openSettings();

    timerCallback();
    startTimerHz (30);
}

UnityLinkEditor::~UnityLinkEditor()
{
    stopTimer();
    setLookAndFeel (nullptr);
}

void UnityLinkEditor::resized()
{
    const float scale = (float) getWidth() / (float) baseW;
    root.setTransform (juce::AffineTransform::scale (scale));
    root.setBounds (0, 0, baseW, baseH);
    layout();

    // IMPORTANTE (bug visto en macOS): cambiar el transform de un componente
    // no siempre invalida su backing store en todas las plataformas. En
    // Windows esto pasaba desapercibido, pero en macOS (peers NSView /
    // CoreGraphics) partes del editor se quedaban sin pintar la primera vez
    // que el host aplicaba la escala, mostrando fondo en blanco o colores
    // a medio pintar en vez del diseño con tarjetas. Forzamos un repintado
    // completo cada vez que cambia el tamaño/escala para evitarlo.
    root.repaint();
}
