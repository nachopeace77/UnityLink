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

/** Dibuja texto relleno con un degradado de forma SEGURA.

    BUG ENCONTRADO EN macOS (la "ventana rota": fondo blanco a la izquierda y
    azul solido a la derecha, tapando el diseno entero). Si la tipografia no se
    puede cargar, "g.setGradientFill (grad); g.drawText (...)" deja un recorte
    de glifos VACIO y el renderer de CoreGraphics lo interpreta como "sin
    recorte": rellena TODA el area de dibujo con el degradado. Como el degradado
    de la firma va de blanco -> blanco verdoso -> menta -> azul en horizontal,
    el resultado era exactamente el patron que veiamos en pantalla (y por eso
    la firma "Nacho Peace" nunca aparecia, y por eso tapaba hasta un fillAll
    magenta de diagnostico: este bloque se pinta al final de paintRoot()).

    Aqui convertimos el texto a Path y rellenamos la Path: si la tipografia
    falla, la Path queda vacia y no se pinta nada (comportamiento seguro), y
    caemos a un texto plano con una tipografia que si carga. Ademas recortamos
    al rectangulo del texto, para que ningun fallo futuro pueda volver a pintar
    fuera de el. */
void drawGradientText (juce::Graphics& g, const juce::String& text, const juce::Font& font,
                       juce::Rectangle<int> area, const juce::ColourGradient& grad,
                       juce::Colour fallbackColour)
{
    juce::GlyphArrangement ga;
    ga.addLineOfText (font, text, (float) area.getX(),
                      (float) area.getCentreY() + font.getHeight() * 0.32f);

    juce::Path p;
    ga.createPath (p);

    g.saveState();
    g.reduceClipRegion (area);   // el dano nunca puede salir de este rectangulo

    if (p.isEmpty())
    {
        // La cursiva embebida no cargo: texto plano con una tipografia que si
        // carga y color solido. Nunca un relleno gigante.
        g.setColour (fallbackColour);
        g.setFont (Fonts::get (Fonts::Medium, font.getHeight() * 0.8f, 0.04f));
        g.drawText (text, area, juce::Justification::centredLeft);
    }
    else
    {
        g.setGradientFill (grad);
        g.fillPath (p);
    }

    g.restoreState();
}

/** Ancho del texto de la firma, con respaldos por si la cursiva no carga (un
    ancho 0 generaria ademas un degradado degenerado de longitud cero). */
float safeScriptTextWidth (const juce::Font& scriptFont, const juce::String& text, float fallback)
{
    float w = juce::GlyphArrangement::getStringWidth (scriptFont, text);
    if (w > 8.0f) return w;
    w = juce::GlyphArrangement::getStringWidth (Fonts::get (Fonts::Medium, scriptFont.getHeight(), 0.04f), text);
    return w > 8.0f ? w : fallback;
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
        drawGradientText (g, "Nacho Peace", sigFont, sigR, sigGrad, Palette::mint);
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
    repaint();
    root.repaint();
}

void UnityLinkEditor::layout()
{
    settingsPanel.setBounds (0, 0, baseW, baseH);
    pillArea = { baseW - 24 - 110 - 12 - 230, 26, 230, 34 };
    settingsButton.setBounds (baseW - 24 - 110, 26, 110, 34);
    updateLink.setBounds (118, 74, 420, 16);

    leftCard  = { 24, 92, 300, 484 };
    midCard   = { 340, 92, 300, 484 };
    rightCard = { 656, 92, 300, 484 };

    // Transmision
    {
        auto r = leftCard.reduced (20);
        liveButton.setBounds (r.getX() + (r.getWidth() - 206) / 2, r.getY() + 22, 206, 206);
        meter.setBounds (r.getX(), r.getY() + 290, r.getWidth(), 22);
        qualityBox.setBounds (r.getX(), r.getY() + 346, r.getWidth(), 34);
        passwordEditor.setBounds (r.getX(), r.getY() + 410, r.getWidth(), 34);
    }

    // Sala
    {
        auto r = midCard.reduced (20);
        qr.setBounds (r.getX() + (r.getWidth() - 172) / 2, r.getY() + 84, 172, 172);
        copyLinkButton.setBounds (r.getX(), r.getY() + 362, r.getWidth(), 40);
        newRoomButton.setBounds (r.getX(), r.getY() + 410, r.getWidth(), 34);
    }

    // Comentarios
    {
        auto r = rightCard.reduced (20);
        talkbackButton.setBounds (r.getX(), r.getY() + 22, 96, 32);
        talkbackSlider.setBounds (r.getX() + 108, r.getY() + 22, r.getWidth() - 108, 32);
        commentsList.setBounds (r.getX() - 4, r.getY() + 112, r.getWidth() + 8, 236);
        chatEditor.setBounds (r.getX(), r.getY() + 362, r.getWidth() - 86, 40);
        sendButton.setBounds (r.getRight() - 78, r.getY() + 362, 78, 40);
        copyNotesButton.setBounds (r.getX(), r.getY() + 410, (r.getWidth() - 8) * 6 / 10, 34);
        clearButton.setBounds (copyNotesButton.getRight() + 8, r.getY() + 410, r.getRight() - copyNotesButton.getRight() - 8, 34);
    }
}

void UnityLinkEditor::paintRoot (juce::Graphics& g)
{
    // Fondo
    g.fillAll (Palette::bg);
    {
        juce::ColourGradient glowA (Palette::blue.withAlpha (0.10f), 120, 40, Palette::blue.withAlpha (0.0f), 560, 360, true);
        g.setGradientFill (glowA);
        g.fillAll();
        juce::ColourGradient glowB (Palette::mint.withAlpha (0.07f), (float) baseW - 80, (float) baseH - 40,
                                    Palette::mint.withAlpha (0.0f), (float) baseW - 520, 180, true);
        g.setGradientFill (glowB);
        g.fillAll();
    }

    // Cabecera: onda + UNITYLINK
    drawWave (g, { 28.0f, 22.0f, 74.0f, 40.0f }, 6.0f);
    {
        auto font = Fonts::get (Fonts::Medium, 34.0f, 0.18f);
        const int x0 = 118;
        juce::GlyphArrangement ga;
        ga.addLineOfText (font, "UNITYLINK", (float) x0, 50.0f);
        for (int i = 0; i < ga.getNumGlyphs(); ++i)
        {
            g.setColour (i < 5 ? Palette::text : Palette::mint);
            ga.getGlyph (i).draw (g);
        }

        g.setColour (Palette::dim);
        g.setFont (Fonts::get (Fonts::Medium, 11.5f, 0.32f));
        g.drawText (U8 ("REAL-TIME REMOTE LISTENING  ·  v" UNITYLINK_VERSION), x0 + 2, 56, 420, 16, juce::Justification::centredLeft);
    }

    // Pildora de estado
    {
        auto pill = pillArea.toFloat();
        g.setColour (Palette::card);
        g.fillRoundedRectangle (pill, pill.getHeight() * 0.5f);
        g.setColour (Palette::cardEdge);
        g.drawRoundedRectangle (pill.reduced (0.5f), pill.getHeight() * 0.5f, 1.0f);

        juce::Colour dot = Palette::faint;
        if (lastStatus == StreamEngine::Status::Live)       dot = Palette::mint;
        if (lastStatus == StreamEngine::Status::Connecting) dot = Palette::amber;
        if (lastStatus == StreamEngine::Status::Error)      dot = Palette::danger;

        const auto dc = juce::Point<float> (pill.getX() + 20.0f, pill.getCentreY());
        if (lastStatus == StreamEngine::Status::Live)
        {
            const float a = 0.5f + 0.5f * std::sin (pulse);
            g.setColour (dot.withAlpha (0.25f * a));
            g.fillEllipse (juce::Rectangle<float> (14, 14).withCentre (dc));
        }
        g.setColour (dot);
        g.fillEllipse (juce::Rectangle<float> (8, 8).withCentre (dc));

        g.setColour (Palette::text);
        g.setFont (Fonts::get (Fonts::SemiBold, 13.0f, 0.12f));
        g.drawText (statusText, pill.withTrimmedLeft (34).withTrimmedRight (12), juce::Justification::centredLeft, true);
    }

    drawCard (g, leftCard);
    drawCard (g, midCard);
    drawCard (g, rightCard);

    // --- Transmision
    {
        auto r = leftCard.reduced (20);
        drawLabel (g, T ("TRANSMISIÓN", "BROADCAST"), r.getX(), r.getY(), r.getWidth());
        g.setColour (lastStatus == StreamEngine::Status::Error ? Palette::danger : Palette::text.withAlpha (0.85f));
        g.setFont (Fonts::get (Fonts::Medium, 13.5f));
        g.drawFittedText (statusDetail, r.getX(), r.getY() + 232, r.getWidth(), 36, juce::Justification::centred, 2);
        drawLabel (g, T ("SEÑAL ENVIADA", "OUTGOING SIGNAL"), r.getX(), r.getY() + 272, r.getWidth());
        drawLabel (g, T ("CALIDAD", "QUALITY"), r.getX(), r.getY() + 328, r.getWidth());
        drawLabel (g, T ("CONTRASEÑA (OPCIONAL)", "PASSWORD (OPTIONAL)"), r.getX(), r.getY() + 392, r.getWidth());

        g.setFont (Fonts::get (Fonts::SemiBold, 11.5f, 0.08f));
        g.setColour (peakHoldDb > -0.05f ? Palette::danger : Palette::text.withAlpha (0.85f));
        g.drawText (peakHoldDb <= -99.0f ? T ("PICO  -INF", "PEAK  -INF") : T ("PICO  ", "PEAK  ") + juce::String (peakHoldDb, 1) + " dBFS",
                    r.getX(), r.getY() + 272, r.getWidth(), 14, juce::Justification::centredRight);

        const double kbps = proc.engine.getKbps();
        if (kbps > 0.5)
        {
            g.setColour (Palette::dim);
            g.setFont (Fonts::get (Fonts::Medium, 11.5f, 0.1f));
            g.drawText (juce::String (juce::roundToInt (kbps)) + " KBPS", r.getX(), r.getY() + 328, r.getWidth(), 14,
                        juce::Justification::centredRight);
        }
    }

    // --- Sala
    {
        auto r = midCard.reduced (20);
        drawLabel (g, T ("SALA PRIVADA", "PRIVATE ROOM"), r.getX(), r.getY(), r.getWidth());

        const auto& room = proc.settings.room;
        g.setColour (Palette::text);
        g.setFont (Fonts::get (Fonts::SemiBold, 38.0f, 0.22f));
        g.drawText (room.substring (0, 3) + " " + room.substring (3), r.getX(), r.getY() + 22, r.getWidth(), 48,
                    juce::Justification::centred);

        g.setColour (linkText.isEmpty() ? Palette::dim : Palette::mint);
        g.setFont (Fonts::get (Fonts::Medium, 13.0f));
        g.drawFittedText (linkText.isEmpty() ? T ("Sin servidor configurado", "No server configured") : linkText.fromFirstOccurrenceOf ("://", false, false),
                          r.getX(), r.getY() + 266, r.getWidth(), 34, juce::Justification::centred, 2, 0.8f);

        const int n = proc.engine.getListenerCount();
        auto names = proc.engine.getListenerNames().joinIntoString (", ");
        g.setColour (Palette::dim);
        g.setFont (Fonts::get (Fonts::Medium, 13.0f));
        g.drawFittedText (n == 0 ? T ("Nadie escuchando todavía", "Nobody listening yet")
                                 : (juce::String (n) + (n == 1 ? T (" oyente: ", " listener: ") : T (" oyentes: ", " listeners: ")) + names),
                          r.getX(), r.getY() + 304, r.getWidth(), 36, juce::Justification::centred, 2, 0.85f);
    }

    // --- Comentarios
    {
        auto r = rightCard.reduced (20);
        drawLabel (g, T ("TALKBACK  ·  VOZ DEL CLIENTE", "TALKBACK  ·  CLIENT VOICE"), r.getX(), r.getY(), r.getWidth());

        const float db = (float) talkbackSlider.getValue();
        g.setColour (Palette::dim);
        g.setFont (Fonts::get (Fonts::SemiBold, 11.5f, 0.08f));
        g.drawText (db <= -59.5f ? T ("-INF", "-INF") : (db > 0 ? "+" : "") + juce::String (db, 1) + " dB",
                    r.getX(), r.getY(), r.getWidth(), 14, juce::Justification::centredRight);

        // indicador de voz
        auto ind = juce::Rectangle<float> ((float) r.getX(), (float) r.getY() + 64.0f, (float) r.getWidth(), 26.0f);
        const bool speaking = talkerName.isNotEmpty() && proc.talkbackEnabled;
        g.setColour (speaking ? Palette::mint.withAlpha (0.10f) : Palette::bg2);
        g.fillRoundedRectangle (ind, 8.0f);
        const auto dc = juce::Point<float> (ind.getX() + 14.0f, ind.getCentreY());
        if (speaking)
        {
            g.setColour (Palette::mint.withAlpha (0.25f + 0.25f * std::sin (pulse * 1.5f)));
            g.fillEllipse (juce::Rectangle<float> (14, 14).withCentre (dc));
        }
        g.setColour (speaking ? Palette::mint : Palette::faint);
        g.fillEllipse (juce::Rectangle<float> (7, 7).withCentre (dc));
        g.setColour (speaking ? Palette::text : Palette::dim);
        g.setFont (Fonts::get (Fonts::Medium, 13.0f));
        g.drawText (! proc.talkbackEnabled ? T ("Talkback apagado", "Talkback off")
                    : speaking ? talkerName + T (" te está hablando", " is talking to you")
                               : T ("Esperando la voz del cliente", "Waiting for your client's voice"),
                    ind.withTrimmedLeft (28.0f).withTrimmedRight (70.0f), juce::Justification::centredLeft, true);

        // nivel de la voz
        auto lvl = juce::Rectangle<float> (ind.getRight() - 64.0f, ind.getCentreY() - 2.5f, 54.0f, 5.0f);
        g.setColour (Palette::bg.withAlpha (0.8f));
        g.fillRoundedRectangle (lvl, 2.5f);
        const float norm = juce::jlimit (0.0f, 1.0f, juce::jmap (juce::Decibels::gainToDecibels (talkLevel, -60.0f), -60.0f, 0.0f, 0.0f, 1.0f));
        g.setColour (Palette::mint);
        g.fillRoundedRectangle (lvl.withWidth (lvl.getWidth() * norm), 2.5f);

        drawLabel (g, T ("COMENTARIOS DEL CLIENTE", "CLIENT COMMENTS"), r.getX(), r.getY() + 98, r.getWidth());
        const auto count = (int) commentsList.getComments().size();
        if (count > 0)
        {
            g.setColour (Palette::mint);
            g.setFont (Fonts::get (Fonts::SemiBold, 12.0f));
            g.drawText (juce::String (count), r.getX(), r.getY() + 98, r.getWidth(), 14, juce::Justification::centredRight);
        }
    }

    // Firma inferior (premium: texto de marca + cursiva "Nacho Peace")
    {
        const juce::String leftText = U8 ("PEACE AUDIO LABS");
        auto leftFont = Fonts::get (Fonts::Medium, 10.5f, 0.3f);
        const float leftW = juce::GlyphArrangement::getStringWidth (leftFont, leftText);

        const juce::String label = T ("DISEÑADO POR", "DESIGNED BY");
        auto labelFont = Fonts::get (Fonts::SemiBold, 9.0f, 0.34f);
        const float labelW = juce::GlyphArrangement::getStringWidth (labelFont, label);

        const juce::String sigName = "Nacho Peace";
        auto sigFont = Fonts::script (22.0f);
        const float sigW = safeScriptTextWidth (sigFont, sigName, 130.0f);

        const float gap1 = 16.0f, gap2 = 16.0f;
        const float sigBlockW = juce::jmax (labelW, sigW);
        const float totalW = leftW + gap1 + 1.0f + gap2 + sigBlockW;
        float x = (float) baseW * 0.5f - totalW * 0.5f;
        const float y0 = (float) baseH - 38.0f;

        g.setColour (Palette::dim);
        g.setFont (leftFont);
        g.drawText (leftText, (int) x, (int) y0 + 11, (int) leftW + 4, 16, juce::Justification::centredLeft);
        x += leftW + gap1;

        g.setColour (Palette::faint);
        g.drawLine (x, y0 + 2.0f, x, y0 + 30.0f, 1.0f);
        x += 1.0f + gap2;

        g.setColour (Palette::dim);
        g.setFont (labelFont);
        g.drawText (label, (int) x, (int) y0, (int) sigBlockW + 6, 11, juce::Justification::centredLeft);

        // Mismo degradado de 3 tonos que usa la firma en los demas plugins de la
        // marca (blanco -> menta palido -> menta -> azul de marca).
        juce::ColourGradient sigGrad (juce::Colours::white, x, y0 + 12.0f, Palette::blue, x + sigW, y0 + 12.0f, false);
        sigGrad.addColour (0.35, juce::Colour (0xffd6fbf3));
        sigGrad.addColour (0.72, Palette::mint);
        drawGradientText (g, sigName, sigFont,
                          juce::Rectangle<int> ((int) x, (int) y0 + 9, (int) sigW + 6, 26),
                          sigGrad, Palette::mint);

        juce::Path swoosh;
        swoosh.startNewSubPath (x + 2.0f, y0 + 33.0f);
        swoosh.cubicTo (x + sigW * 0.4f, y0 + 30.0f, x + sigW * 0.75f, y0 + 30.0f, x + sigW, y0 + 32.0f);
        g.setGradientFill (juce::ColourGradient (Palette::mint.withAlpha (0.0f), x, y0 + 31.0f,
                                                  Palette::blue.withAlpha (0.75f), x + sigW, y0 + 31.0f, false));
        g.strokePath (swoosh, juce::PathStrokeType (1.3f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));
    }

    // Toast
    if (toastFrames > 0 && toastText.isNotEmpty())
    {
        const float alpha = juce::jmin (1.0f, (float) toastFrames / 12.0f);
        auto font = Fonts::get (Fonts::Medium, 14.0f);
        const float w = juce::GlyphArrangement::getStringWidth (font, toastText) + 44.0f;
        auto t = juce::Rectangle<float> (w, 38.0f).withCentre ({ baseW * 0.5f, baseH - 44.0f });
        g.setColour (Palette::card.brighter (0.1f).withAlpha (0.96f * alpha));
        g.fillRoundedRectangle (t, 19.0f);
        g.setColour (Palette::mint.withAlpha (0.6f * alpha));
        g.drawRoundedRectangle (t, 19.0f, 1.0f);
        g.setColour (Palette::text.withAlpha (alpha));
        g.setFont (font);
        g.drawText (toastText, t, juce::Justification::centred);
    }
}

void UnityLinkEditor::timerCallback()
{
    auto& engine = proc.engine;

    {
        const float peakNow = juce::jmax (proc.getPeak (0), proc.getPeak (1));
        const float dbNow = peakNow > 0.0f ? juce::Decibels::gainToDecibels (peakNow, -100.0f) : -100.0f;
        if (dbNow >= peakHoldDb) { peakHoldDb = dbNow; peakHoldFrames = 45; }
        else if (--peakHoldFrames < 0) peakHoldDb = juce::jmax (dbNow, peakHoldDb - 0.6f);
    }
    proc.decayPeaks();
    meter.setLevels (proc.getPeak (0), proc.getPeak (1));

    {
        const auto t = engine.getTalker();
        const float lvl = engine.getTalkbackLevel();
        if (t != talkerName) { talkerName = t; root.repaint (rightCard); }
        if (std::abs (lvl - talkLevel) > 0.001f || talkerName.isNotEmpty()) { talkLevel = lvl; root.repaint (rightCard.withHeight (120)); }
    }
    liveButton.tick();
    pulse += 0.12f;

    const auto st = engine.isActive() ? engine.getStatus() : StreamEngine::Status::Offline;
    const int listeners = engine.getListenerCount();

    juce::String newStatus, newDetail;
    switch (st)
    {
        case StreamEngine::Status::Offline:
            liveButton.setState (LiveButton::State::Off);
            newStatus = T ("LISTO", "READY");
            newDetail = proc.settings.serverUrl.isEmpty() ? T ("Configura tu servidor en AJUSTES para empezar", "Set up your server in SETTINGS to start")
                                                          : T ("Pon UnityLink al final de tu master y pulsa GO LIVE", "Put UnityLink last on your master and press GO LIVE");
            break;
        case StreamEngine::Status::Connecting:
            liveButton.setState (LiveButton::State::Connecting);
            newStatus = T ("CONECTANDO", "CONNECTING");
            newDetail = engine.getStatusMessage();
            break;
        case StreamEngine::Status::Live:
            liveButton.setState (LiveButton::State::Live);
            newStatus = T ("EN VIVO  ·  ", "LIVE  ·  ") + juce::String (listeners) + (listeners == 1 ? T (" OYENTE", " LISTENER") : T (" OYENTES", " LISTENERS"));
            newDetail = listeners == 0 ? T ("Transmitiendo. Envía el link a tu cliente.", "Streaming. Send the link to your client.")
                                       : T ("Tu cliente está escuchando en tiempo real", "Your client is listening in real time");
            break;
        case StreamEngine::Status::Error:
            liveButton.setState (LiveButton::State::Error);
            newStatus = T ("SIN CONEXIÓN", "OFFLINE");
            newDetail = engine.getStatusMessage();
            break;
    }

    bool changed = newStatus != statusText || newDetail != statusDetail || st != lastStatus || listeners != lastListeners;
    statusText = newStatus;
    statusDetail = newDetail;
    lastStatus = st;
    lastListeners = listeners;

    const auto link = proc.getListenerUrl();
    if (link != linkText)
    {
        linkText = link;
        qr.setText (link);
        changed = true;
    }

    if (engine.getCommentsVersion() != lastCommentsVersion)
    {
        lastCommentsVersion = engine.getCommentsVersion();
        commentsList.setComments (engine.getComments());
        changed = true;
    }

    if (toastFrames > 0)
    {
        --toastFrames;
        root.repaint (0, baseH - 50, baseW, 50);
    }

    static int slow = 0;
    if (changed || (++slow % 15) == 0)
        root.repaint();
    else if (st == StreamEngine::Status::Live)
    {
        root.repaint (pillArea);
        root.repaint (leftCard.getX(), leftCard.getY() + 290, leftCard.getWidth(), 20);
    }
}

void UnityLinkEditor::sendComment()
{
    const auto text = chatEditor.getText().trim();
    if (text.isEmpty()) return;

    if (! proc.engine.isActive() || proc.engine.getStatus() != StreamEngine::Status::Live)
    {
        showToast (T ("Conéctate (GO LIVE) para responder al cliente", "Go live to reply to your client"));
        return;
    }

    proc.engine.sendChat (text);
    chatEditor.clear();
}

void UnityLinkEditor::copyNotes()
{
    const auto& comments = commentsList.getComments();
    if (comments.empty()) { showToast (T ("Todavía no hay comentarios", "No comments yet")); return; }

    juce::String notes;
    notes << "UnityLink  -  " << T ("Sala ", "Room ") << proc.settings.room << "  -  "
          << juce::Time::getCurrentTime().toString (true, true, false) << "\n\n";

    for (const auto& c : comments)
        notes << "[" << CommentsList::formatTime (c.positionSec) << "]  "
              << (c.fromStudio ? T ("Estudio", "Studio") : c.from) << ": " << c.text << "\n";

    juce::SystemClipboard::copyTextToClipboard (notes);
    showToast (T ("Notas de revisión copiadas al portapapeles", "Revision notes copied to the clipboard"));
}

void UnityLinkEditor::openSettings()
{
    settingsPanel.open (proc.settings.serverUrl, proc.settings.studioName, proc.languagePref);
}

void UnityLinkEditor::applyLanguage()
{
    settingsButton.setButtonText (T ("AJUSTES", "SETTINGS"));
    copyLinkButton.setButtonText (T ("COPIAR LINK", "COPY LINK"));
    newRoomButton.setButtonText (T ("NUEVA SALA", "NEW ROOM"));
    sendButton.setButtonText (T ("ENVIAR", "SEND"));
    copyNotesButton.setButtonText (T ("COPIAR NOTAS", "COPY NOTES"));
    clearButton.setButtonText (T ("LIMPIAR", "CLEAR"));
    talkbackButton.setButtonText (proc.talkbackEnabled ? T ("ACTIVO", "ON") : T ("APAGADO", "OFF"));

    qualityBox.clear (juce::dontSendNotification);
    qualityBox.addItemList (StreamEngine::qualityNames(), 1);
    qualityBox.setSelectedItemIndex (proc.settings.quality, juce::dontSendNotification);

    passwordEditor.setTextToShowWhenEmpty (T ("Sin contraseña", "No password"), Palette::faint);
    chatEditor.setTextToShowWhenEmpty (T ("Responder al cliente…", "Reply to your client…"), Palette::faint);
    settingsPanel.applyLanguage();
    commentsList.repaint();
    statusText.clear();
    root.repaint();
}

void UnityLinkEditor::showToast (const juce::String& t)
{
    toastText = t;
    toastFrames = 90;
    root.repaint();
}
