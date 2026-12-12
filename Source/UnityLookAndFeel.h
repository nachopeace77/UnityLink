#pragma once

#include <juce_gui_basics/juce_gui_basics.h>

#if UNITYLINK_HAS_FONTS
 #include "BinaryData.h"
#endif

namespace unitylink
{
namespace Palette
{
    const juce::Colour bg        { 0xff07090f };
    const juce::Colour bg2       { 0xff0c1019 };
    const juce::Colour card      { 0xff10151f };
    const juce::Colour cardEdge  { 0xff1c2433 };
    const juce::Colour text      { 0xffe8ecf5 };
    const juce::Colour dim       { 0xff7d889e };
    const juce::Colour faint     { 0xff3a4558 };
    const juce::Colour blue      { 0xff3fa9ff };
    const juce::Colour cyan      { 0xff38c6e8 };
    const juce::Colour mint      { 0xff2ef2c9 };
    const juce::Colour danger    { 0xffff5c7a };
    const juce::Colour amber     { 0xffffc857 };
}

#if UNITYLINK_HAS_FONTS
/** Las 4 tipografías embebidas, cargadas una sola vez y compartidas entre
    todas las instancias del plugin (en vez de "static" dentro de una
    función): así evitamos el riesgo de crash al cerrar el DAW por el orden
    de destrucción de los "static" de una librería dinámica. JUCE resuelve
    esto justamente con SharedResourcePointer: crea el recurso la primera
    vez que hace falta y lo destruye cuando la última instancia lo suelta. */
struct UnityLinkFontData
{
    UnityLinkFontData()
        : light    (juce::Typeface::createSystemTypefaceFor (BinaryData::BarlowLight_ttf,    (size_t) BinaryData::BarlowLight_ttfSize)),
          medium   (juce::Typeface::createSystemTypefaceFor (BinaryData::BarlowMedium_ttf,   (size_t) BinaryData::BarlowMedium_ttfSize)),
          semiBold (juce::Typeface::createSystemTypefaceFor (BinaryData::BarlowSemiBold_ttf, (size_t) BinaryData::BarlowSemiBold_ttfSize)),
          script   (juce::Typeface::createSystemTypefaceFor (BinaryData::AlluraRegular_ttf,  (size_t) BinaryData::AlluraRegular_ttfSize))
    {}

    juce::Typeface::Ptr light, medium, semiBold, script;
};
#endif

struct Fonts
{
    enum Weight { Light, Medium, SemiBold };

    static juce::Typeface::Ptr typeface (Weight w)
    {
       #if UNITYLINK_HAS_FONTS
        juce::SharedResourcePointer<UnityLinkFontData> fd;
        switch (w)
        {
            case Light:    return fd->light;
            case Medium:   return fd->medium;
            case SemiBold: return fd->semiBold;
        }
        return nullptr;
       #else
        juce::ignoreUnused (w);
        return nullptr;
       #endif
    }

    static juce::Font get (Weight w, float height, float tracking = 0.0f)
    {
        juce::FontOptions o;
        if (auto tf = typeface (w)) o = o.withTypeface (tf);
        else if (w == SemiBold)     o = o.withStyle ("Bold");
        return juce::Font (o.withHeight (height).withKerningFactor (tracking));
    }

    /** Allura: la cursiva de la firma "Nacho Peace" (la misma fuente que usan
        los demás plugins de Peace Audio Labs). */
    static juce::Typeface::Ptr scriptTypeface()
    {
       #if UNITYLINK_HAS_FONTS
        juce::SharedResourcePointer<UnityLinkFontData> fd;
        return fd->script;
       #else
        return nullptr;
       #endif
    }

    static juce::Font script (float height)
    {
        juce::FontOptions o;
        if (auto tf = scriptTypeface()) o = o.withTypeface (tf);
        else                            o = o.withStyle ("Italic"); // respaldo si no hay binario embebido
        return juce::Font (o.withHeight (height));
    }
};

/** Onda del logo Unity (trazo con degradado azul → menta). */
inline juce::Path makeWavePath (juce::Rectangle<float> r)
{
    auto P = [r] (float x, float y) { return juce::Point<float> (r.getX() + x * r.getWidth(), r.getY() + y * r.getHeight()); };
    juce::Path p;
    p.startNewSubPath (P (0.00f, 0.39f));
    p.cubicTo (P (0.04f, 0.62f), P (0.06f, 0.96f), P (0.09f, 0.96f));
    p.cubicTo (P (0.15f, 0.96f), P (0.20f, 0.04f), P (0.29f, 0.04f));
    p.cubicTo (P (0.36f, 0.04f), P (0.41f, 0.57f), P (0.48f, 0.57f));
    p.cubicTo (P (0.55f, 0.57f), P (0.58f, 0.33f), P (0.67f, 0.33f));
    p.cubicTo (P (0.76f, 0.33f), P (0.80f, 0.40f), P (0.88f, 0.39f));
    p.lineTo  (P (1.00f, 0.39f));
    return p;
}

inline void drawWave (juce::Graphics& g, juce::Rectangle<float> r, float thickness, float alpha = 1.0f)
{
    auto path = makeWavePath (r.reduced (thickness * 0.5f));
    g.setGradientFill (juce::ColourGradient (Palette::blue.withMultipliedAlpha (alpha), r.getX(), r.getCentreY(),
                                             Palette::mint.withMultipliedAlpha (alpha), r.getRight(), r.getCentreY(), false));
    g.strokePath (path, juce::PathStrokeType (thickness, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));
}

class UnityLookAndFeel final : public juce::LookAndFeel_V4
{
public:
    UnityLookAndFeel()
    {
        using namespace Palette;
        setColour (juce::ResizableWindow::backgroundColourId, bg);
        setColour (juce::TextEditor::backgroundColourId, bg2);
        setColour (juce::TextEditor::textColourId, text);
        setColour (juce::TextEditor::outlineColourId, cardEdge);
        setColour (juce::TextEditor::focusedOutlineColourId, mint.withAlpha (0.6f));
        setColour (juce::TextEditor::highlightColourId, mint.withAlpha (0.25f));
        setColour (juce::TextEditor::highlightedTextColourId, text);
        setColour (juce::CaretComponent::caretColourId, mint);
        setColour (juce::ComboBox::backgroundColourId, bg2);
        setColour (juce::ComboBox::textColourId, text);
        setColour (juce::ComboBox::outlineColourId, cardEdge);
        setColour (juce::ComboBox::arrowColourId, mint);
        setColour (juce::PopupMenu::backgroundColourId, card);
        setColour (juce::PopupMenu::textColourId, text);
        setColour (juce::PopupMenu::highlightedBackgroundColourId, mint.withAlpha (0.15f));
        setColour (juce::PopupMenu::highlightedTextColourId, mint);
        setColour (juce::TextButton::buttonColourId, bg2);
        setColour (juce::TextButton::textColourOffId, text);
        setColour (juce::TextButton::textColourOnId, mint);
        setColour (juce::ListBox::backgroundColourId, juce::Colours::transparentBlack);
        setColour (juce::ScrollBar::thumbColourId, faint);
        setColour (juce::Label::textColourId, text);
    }

    juce::Typeface::Ptr getTypefaceForFont (const juce::Font& f) override
    {
        if (auto tf = Fonts::typeface (f.isBold() ? Fonts::SemiBold : Fonts::Medium))
            return tf;
        return LookAndFeel_V4::getTypefaceForFont (f);
    }

    juce::Font getTextButtonFont (juce::TextButton&, int h) override
    {
        return Fonts::get (Fonts::SemiBold, juce::jmin (14.0f, (float) h * 0.42f), 0.08f);
    }

    juce::Font getComboBoxFont (juce::ComboBox&) override { return Fonts::get (Fonts::Medium, 14.0f); }
    juce::Font getPopupMenuFont() override               { return Fonts::get (Fonts::Medium, 15.0f); }

    void drawButtonBackground (juce::Graphics& g, juce::Button& b, const juce::Colour&,
                               bool over, bool down) override
    {
        auto r = b.getLocalBounds().toFloat().reduced (0.5f);
        const bool accent = b.getProperties()["accent"];

        if (accent)
        {
            g.setGradientFill (juce::ColourGradient (Palette::blue, r.getX(), r.getY(), Palette::mint, r.getRight(), r.getBottom(), false));
            g.fillRoundedRectangle (r, 8.0f);
            if (over || down)
            {
                g.setColour (juce::Colours::white.withAlpha (down ? 0.18f : 0.10f));
                g.fillRoundedRectangle (r, 8.0f);
            }
            return;
        }

        g.setColour (Palette::bg2.brighter (over ? 0.25f : 0.0f));
        g.fillRoundedRectangle (r, 8.0f);
        g.setColour (over ? Palette::mint.withAlpha (0.55f) : Palette::cardEdge);
        g.drawRoundedRectangle (r, 8.0f, 1.0f);
    }

    void drawButtonText (juce::Graphics& g, juce::TextButton& b, bool, bool) override
    {
        const bool accent = b.getProperties()["accent"];
        g.setFont (getTextButtonFont (b, b.getHeight()));
        g.setColour (accent ? Palette::bg : Palette::text.withAlpha (b.isEnabled() ? 1.0f : 0.4f));
        g.drawFittedText (b.getButtonText(), b.getLocalBounds().reduced (6, 2), juce::Justification::centred, 1);
    }

    void drawComboBox (juce::Graphics& g, int w, int h, bool, int, int, int, int, juce::ComboBox& box) override
    {
        auto r = juce::Rectangle<float> (0, 0, (float) w, (float) h).reduced (0.5f);
        g.setColour (Palette::bg2);
        g.fillRoundedRectangle (r, 8.0f);
        g.setColour (box.isMouseOver (true) ? Palette::mint.withAlpha (0.5f) : Palette::cardEdge);
        g.drawRoundedRectangle (r, 8.0f, 1.0f);

        juce::Path arrow;
        const float cx = (float) w - 16.0f, cy = (float) h * 0.5f;
        arrow.startNewSubPath (cx - 4.0f, cy - 2.0f);
        arrow.lineTo (cx, cy + 2.5f);
        arrow.lineTo (cx + 4.0f, cy - 2.0f);
        g.setColour (Palette::mint);
        g.strokePath (arrow, juce::PathStrokeType (1.6f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));
    }

    void positionComboBoxText (juce::ComboBox& box, juce::Label& label) override
    {
        label.setBounds (8, 1, box.getWidth() - 30, box.getHeight() - 2);
        label.setFont (getComboBoxFont (box));
    }

    void drawLinearSlider (juce::Graphics& g, int x, int y, int w, int h, float pos, float, float,
                           juce::Slider::SliderStyle, juce::Slider& s) override
    {
        auto track = juce::Rectangle<float> ((float) x, (float) y + (float) h * 0.5f - 3.0f, (float) w, 6.0f);
        g.setColour (Palette::bg2.brighter (0.15f));
        g.fillRoundedRectangle (track, 3.0f);

        auto filled = track.withRight (pos);
        g.setGradientFill (juce::ColourGradient (Palette::blue, track.getX(), 0, Palette::mint, track.getRight(), 0, false));
        g.setOpacity (s.isEnabled() ? 1.0f : 0.35f);
        g.fillRoundedRectangle (filled, 3.0f);
        g.setOpacity (1.0f);

        const float r = s.isMouseOverOrDragging() ? 8.0f : 7.0f;
        g.setColour (Palette::text);
        g.fillEllipse (juce::Rectangle<float> (r * 2, r * 2).withCentre ({ pos, track.getCentreY() }));
    }

    void fillTextEditorBackground (juce::Graphics& g, int w, int h, juce::TextEditor&) override
    {
        g.setColour (Palette::bg2);
        g.fillRoundedRectangle (0.0f, 0.0f, (float) w, (float) h, 8.0f);
    }

    void drawTextEditorOutline (juce::Graphics& g, int w, int h, juce::TextEditor& e) override
    {
        g.setColour (e.hasKeyboardFocus (true) ? Palette::mint.withAlpha (0.6f) : Palette::cardEdge);
        g.drawRoundedRectangle (0.5f, 0.5f, (float) w - 1.0f, (float) h - 1.0f, 8.0f, 1.0f);
    }
};
} // namespace unitylink
