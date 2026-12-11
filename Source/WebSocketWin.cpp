// WebSocket seguro (wss://) nativo de Windows mediante WinHTTP (Windows 8+).
#ifdef _WIN32

#ifndef NOMINMAX
 #define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
 #define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <winhttp.h>
#pragma comment (lib, "winhttp.lib")

#include "WebSocketClient.h"
#include "Lang.h"
#include <atomic>
#include <string>
#include <thread>
#include <vector>

namespace unitylink
{
namespace
{
class WinHttpWebSocket final : public WebSocketClient
{
public:
    ~WinHttpWebSocket() override { close(); }

    bool connect (const juce::String& url, juce::String& error) override
    {
        const auto ep = parse (url);
        if (! ep.valid) { error = T ("URL de servidor inválida", "Invalid server URL"); return false; }

        session = WinHttpOpen (L"UnityLink/1.0", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                               WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
        if (session == nullptr) return failWith (error, T ("WinHTTP no disponible", "WinHTTP not available"));

        WinHttpSetTimeouts (session, 8000, 8000, 8000, 15000);

        connection = WinHttpConnect (session, ep.host.toWideCharPointer(), (INTERNET_PORT) ep.port, 0);
        if (connection == nullptr) return failWith (error, T ("No se pudo resolver ", "Could not resolve ") + ep.host);

        HINTERNET request = WinHttpOpenRequest (connection, L"GET", ep.path.toWideCharPointer(), nullptr,
                                                WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES,
                                                ep.secure ? WINHTTP_FLAG_SECURE : 0);
        if (request == nullptr) return failWith (error, T ("No se pudo crear la petición", "Could not create the request"));

        bool ok = WinHttpSetOption (request, WINHTTP_OPTION_UPGRADE_TO_WEB_SOCKET, nullptr, 0)
               && WinHttpSendRequest (request, WINHTTP_NO_ADDITIONAL_HEADERS, 0, nullptr, 0, 0, 0)
               && WinHttpReceiveResponse (request, nullptr);

        if (! ok)
        {
            WinHttpCloseHandle (request);
            return failWith (error, T ("No se pudo conectar con ", "Could not connect to ") + ep.host
                                  + " (error " + juce::String ((int) GetLastError()) + ")");
        }

        DWORD status = 0, size = sizeof (status);
        WinHttpQueryHeaders (request, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                             WINHTTP_HEADER_NAME_BY_INDEX, &status, &size, WINHTTP_NO_HEADER_INDEX);

        if (status != 101)
        {
            WinHttpCloseHandle (request);
            return failWith (error, T ("El servidor rechazó la conexión (HTTP ", "The server refused the connection (HTTP ") + juce::String ((int) status) + ")");
        }

        socket = WinHttpWebSocketCompleteUpgrade (request, 0);
        WinHttpCloseHandle (request);

        if (socket == nullptr) return failWith (error, T ("Falló la actualización a WebSocket", "WebSocket upgrade failed"));

        alive = true;
        reader = std::thread ([this] { readLoop(); });
        return true;
    }

    bool sendText (const juce::String& text) override
    {
        if (! alive) return false;
        const juce::ScopedLock sl (sendLock);
        return WinHttpWebSocketSend (socket, WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE,
                                     (PVOID) text.toRawUTF8(), (DWORD) text.getNumBytesAsUTF8()) == NO_ERROR
               || fail();
    }

    bool sendBinary (const void* data, size_t size) override
    {
        if (! alive) return false;
        const juce::ScopedLock sl (sendLock);
        return WinHttpWebSocketSend (socket, WINHTTP_WEB_SOCKET_BINARY_MESSAGE_BUFFER_TYPE,
                                     (PVOID) data, (DWORD) size) == NO_ERROR
               || fail();
    }

    bool poll (juce::StringArray& received, std::vector<juce::MemoryBlock>& binary) override
    {
        const juce::ScopedLock sl (inboxLock);
        received.addArray (inbox);
        inbox.clear();
        for (auto& b : binInbox) binary.push_back (std::move (b));
        binInbox.clear();
        return alive.load();
    }

    void close() override
    {
        alive = false;
        if (socket != nullptr)
        {
            WinHttpWebSocketShutdown (socket, WINHTTP_WEB_SOCKET_SUCCESS_CLOSE_STATUS, nullptr, 0);
            WinHttpCloseHandle (socket); // cancela la lectura pendiente
            socket = nullptr;
        }
        if (reader.joinable()) reader.join();
        if (connection != nullptr) { WinHttpCloseHandle (connection); connection = nullptr; }
        if (session != nullptr)    { WinHttpCloseHandle (session);    session = nullptr; }
    }

private:
    bool fail() { alive = false; return false; }

    bool failWith (juce::String& error, const juce::String& msg)
    {
        error = msg;
        close();
        return false;
    }

    void readLoop()
    {
        std::vector<char> buffer (64 * 1024);
        std::string message;
        std::string binaryMessage;

        while (alive)
        {
            DWORD read = 0;
            WINHTTP_WEB_SOCKET_BUFFER_TYPE type {};
            const DWORD r = WinHttpWebSocketReceive (socket, buffer.data(), (DWORD) buffer.size(), &read, &type);

            if (r == ERROR_WINHTTP_TIMEOUT) continue;
            if (r != NO_ERROR || type == WINHTTP_WEB_SOCKET_CLOSE_BUFFER_TYPE) { alive = false; break; }

            if (type == WINHTTP_WEB_SOCKET_UTF8_FRAGMENT_BUFFER_TYPE)
                message.append (buffer.data(), read);
            else if (type == WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE)
            {
                message.append (buffer.data(), read);
                const juce::ScopedLock sl (inboxLock);
                inbox.add (juce::String::fromUTF8 (message.data(), (int) message.size()));
                message.clear();
            }
            else if (type == WINHTTP_WEB_SOCKET_BINARY_FRAGMENT_BUFFER_TYPE)
                binaryMessage.append (buffer.data(), read);
            else if (type == WINHTTP_WEB_SOCKET_BINARY_MESSAGE_BUFFER_TYPE)
            {
                binaryMessage.append (buffer.data(), read);
                const juce::ScopedLock sl (inboxLock);
                if (binInbox.size() < 500) binInbox.emplace_back (binaryMessage.data(), binaryMessage.size());
                binaryMessage.clear();
            }
        }
    }

    HINTERNET session = nullptr, connection = nullptr, socket = nullptr;
    std::atomic<bool> alive { false };
    std::thread reader;
    juce::CriticalSection sendLock, inboxLock;
    juce::StringArray inbox;
    std::vector<juce::MemoryBlock> binInbox;
};
} // namespace

std::unique_ptr<WebSocketClient> createNativeWebSocket()
{
    return std::make_unique<WinHttpWebSocket>();
}

} // namespace unitylink

#endif
