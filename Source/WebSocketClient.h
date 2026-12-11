#pragma once

#include <juce_core/juce_core.h>
#include "Lang.h"
#include <memory>
#include <vector>

namespace unitylink
{
inline juce::String U8 (const char* utf8) { return juce::String::fromUTF8 (utf8); }

/** Cliente WebSocket mínimo.
    - ws://  : implementación propia sobre juce::StreamingSocket (todas las plataformas)
    - wss:// : pila nativa del sistema (WinHTTP en Windows, NSURLSession en macOS),
               con los certificados del sistema operativo.
*/
class WebSocketClient
{
public:
    virtual ~WebSocketClient() = default;

    virtual bool connect (const juce::String& url, juce::String& error) = 0;
    virtual bool sendText (const juce::String& text) = 0;
    virtual bool sendBinary (const void* data, size_t size) = 0;

    /** Recoge los mensajes recibidos (texto y binarios). Devuelve false si la conexión murió. */
    virtual bool poll (juce::StringArray& received, std::vector<juce::MemoryBlock>& binary) = 0;
    virtual void close() = 0;

    struct Endpoint
    {
        bool valid = false;
        bool secure = false;
        juce::String host;
        int port = 80;
        juce::String path = "/ws";
    };

    static Endpoint parse (const juce::String& url);
    static std::unique_ptr<WebSocketClient> create (const juce::String& url);
};

/** Implementación nativa segura (nullptr si la plataforma no tiene una). */
std::unique_ptr<WebSocketClient> createNativeWebSocket();

} // namespace unitylink
