// WebSocket seguro (wss://) nativo de macOS mediante NSURLSessionWebSocketTask (macOS 10.15+).
#include "WebSocketClient.h"
#include "Lang.h"

#import <Foundation/Foundation.h>
#include <atomic>
#include <memory>
#include <vector>

namespace unitylink
{
namespace
{
struct MacSocketState
{
    std::atomic<bool> alive { true };
    std::atomic<int> pending { 0 };
    juce::CriticalSection lock;
    juce::StringArray inbox;
    std::vector<juce::MemoryBlock> binInbox;
};

static void scheduleReceive (NSURLSessionWebSocketTask* task, std::shared_ptr<MacSocketState> st)
{
    [task receiveMessageWithCompletionHandler: ^(NSURLSessionWebSocketMessage* message, NSError* error)
    {
        if (error != nil || message == nil)
        {
            st->alive = false;
            return;
        }

        if (message.type == NSURLSessionWebSocketMessageTypeString && message.string != nil)
        {
            const juce::ScopedLock sl (st->lock);
            st->inbox.add (juce::String::fromUTF8 ([message.string UTF8String]));
        }
        else if (message.type == NSURLSessionWebSocketMessageTypeData && message.data != nil)
        {
            const juce::ScopedLock sl (st->lock);
            if (st->binInbox.size() < 500)
                st->binInbox.emplace_back ([message.data bytes], (size_t) [message.data length]);
        }

        if (st->alive)
            scheduleReceive (task, st);
    }];
}

class MacWebSocket final : public WebSocketClient
{
public:
    ~MacWebSocket() override { close(); }

    bool connect (const juce::String& url, juce::String& error) override
    {
        const auto ep = parse (url);
        if (! ep.valid) { error = T ("URL de servidor inválida", "Invalid server URL"); return false; }

        const juce::String full = juce::String (ep.secure ? "wss://" : "ws://")
                                + ep.host + ":" + juce::String (ep.port) + ep.path;

        @autoreleasepool
        {
            NSURL* nsurl = [NSURL URLWithString: [NSString stringWithUTF8String: full.toRawUTF8()]];
            if (nsurl == nil) { error = T ("URL de servidor inválida", "Invalid server URL"); return false; }

            NSURLSessionConfiguration* cfg = [NSURLSessionConfiguration ephemeralSessionConfiguration];
            session = [[NSURLSession sessionWithConfiguration: cfg] retain];
            task = [[session webSocketTaskWithURL: nsurl] retain];
            task.maximumMessageSize = 16 * 1024 * 1024;
            [task resume];

            auto opened = std::make_shared<juce::WaitableEvent>();
            auto ok = std::make_shared<std::atomic<bool>> (false);

            [task sendPingWithPongReceiveHandler: ^(NSError* e)
            {
                ok->store (e == nil);
                opened->signal();
            }];

            if (! opened->wait (8000) || ! ok->load())
            {
                error = T ("No se pudo abrir la conexión segura con ", "Could not open a secure connection to ") + ep.host;
                close();
                return false;
            }

            scheduleReceive (task, state);
        }

        return true;
    }

    bool sendText (const juce::String& text) override
    {
        if (! state->alive) return false;

        @autoreleasepool
        {
            NSString* s = [NSString stringWithUTF8String: text.toRawUTF8()];
            auto* msg = [[NSURLSessionWebSocketMessage alloc] initWithString: s];
            send (msg);
            [msg release];
        }
        return true;
    }

    bool sendBinary (const void* data, size_t size) override
    {
        if (! state->alive) return false;
        if (state->pending.load() > 200) return true; // red saturada: descartar para no acumular latencia

        @autoreleasepool
        {
            NSData* d = [NSData dataWithBytes: data length: size];
            auto* msg = [[NSURLSessionWebSocketMessage alloc] initWithData: d];
            send (msg);
            [msg release];
        }
        return true;
    }

    bool poll (juce::StringArray& received, std::vector<juce::MemoryBlock>& binary) override
    {
        {
            const juce::ScopedLock sl (state->lock);
            received.addArray (state->inbox);
            state->inbox.clear();
            for (auto& b : state->binInbox) binary.push_back (std::move (b));
            state->binInbox.clear();
        }
        return state->alive.load();
    }

    void close() override
    {
        state->alive = false;

        if (task != nil)
        {
            [task cancelWithCloseCode: NSURLSessionWebSocketCloseCodeNormalClosure reason: nil];
            [task release];
            task = nil;
        }

        if (session != nil)
        {
            [session invalidateAndCancel];
            [session release];
            session = nil;
        }
    }

private:
    void send (NSURLSessionWebSocketMessage* msg)
    {
        auto st = state;
        st->pending++;
        [task sendMessage: msg completionHandler: ^(NSError* e)
        {
            st->pending--;
            if (e != nil) st->alive = false;
        }];
    }

    NSURLSession* session = nil;
    NSURLSessionWebSocketTask* task = nil;
    std::shared_ptr<MacSocketState> state = std::make_shared<MacSocketState>();
};
} // namespace

std::unique_ptr<WebSocketClient> createNativeWebSocket()
{
    return std::make_unique<MacWebSocket>();
}

} // namespace unitylink
