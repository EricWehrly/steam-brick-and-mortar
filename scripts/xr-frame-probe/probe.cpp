// OpenXR API layer that logs what an app submits each frame and can inject a
// placeholder quad. Diagnostic for docs/bugs.md "Desktop VR: ... Waiting..." [vr-support].
// Modes (XR_PROBE_MODE): log, fill (quad only when a frame has no layers),
// cover (quad on top of every frame). D3D11 sessions only for fill/cover.
//
// No OpenXR SDK here: the declarations below mirror openxr.h and
// openxr_loader_negotiation.h, so field order and type values must match them.
#include <windows.h>
#include <d3d11.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef int32_t XrResult;
typedef uint64_t XrHandle;

enum {
    XR_TYPE_SWAPCHAIN_CREATE_INFO = 9,
    XR_TYPE_EVENT_DATA_SESSION_STATE_CHANGED = 18,
    XR_TYPE_COMPOSITION_LAYER_QUAD = 36,
    XR_TYPE_REFERENCE_SPACE_CREATE_INFO = 37,
    XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO = 55,
    XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO = 56,
    XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO = 57,
    XR_TYPE_GRAPHICS_BINDING_D3D11_KHR = 1000027000,
    XR_TYPE_SWAPCHAIN_IMAGE_D3D11_KHR = 1000027001,
};

struct XrBase { int32_t type; const void* next; };
struct XrNegotiateLoaderInfo { uint32_t structType, structVersion; size_t structSize; uint32_t minInterfaceVersion, maxInterfaceVersion; uint64_t minApiVersion, maxApiVersion; };
typedef XrResult (__stdcall *PFN_voidFunction)();
typedef XrResult (__stdcall *PFN_getProc)(XrHandle, const char*, PFN_voidFunction*);
struct XrApiLayerCreateInfo;
typedef XrResult (__stdcall *PFN_createLayerInstance)(const void*, const XrApiLayerCreateInfo*, XrHandle*);
struct XrNegotiateApiLayerRequest { uint32_t structType, structVersion; size_t structSize; uint32_t layerInterfaceVersion; uint64_t layerApiVersion; PFN_getProc getInstanceProcAddr; PFN_createLayerInstance createApiLayerInstance; };
struct XrApiLayerNextInfo { uint32_t structType, structVersion; size_t structSize; char layerName[256]; PFN_getProc nextGetInstanceProcAddr; PFN_createLayerInstance nextCreateApiLayerInstance; XrApiLayerNextInfo* next; };
struct XrApiLayerCreateInfo { uint32_t structType, structVersion; size_t structSize; void* loaderInstance; char settingsFileLocation[512]; XrApiLayerNextInfo* nextInfo; };

struct XrSessionCreateInfo { int32_t type; const void* next; uint64_t createFlags, systemId; };
struct XrGraphicsBindingD3D11 { int32_t type; const void* next; ID3D11Device* device; };
struct XrSwapchainCreateInfo { int32_t type; const void* next; uint64_t createFlags, usageFlags; int64_t format; uint32_t sampleCount, width, height, faceCount, arraySize, mipCount; };
struct XrSwapchainImageD3D11 { int32_t type; void* next; ID3D11Texture2D* texture; };
struct XrImageWaitInfo { int32_t type; const void* next; int64_t timeout; };
struct XrPosef { float qx, qy, qz, qw, x, y, z; };
struct XrReferenceSpaceCreateInfo { int32_t type; const void* next; int32_t referenceSpaceType; XrPosef pose; };
struct XrSwapchainSubImage { XrHandle swapchain; int32_t x, y, width, height; uint32_t imageArrayIndex; };
struct XrCompositionLayerQuad { int32_t type; const void* next; uint64_t layerFlags; XrHandle space; int32_t eyeVisibility; XrSwapchainSubImage subImage; XrPosef pose; float width, height; };
struct XrCompositionLayerProjection { int32_t type; const void* next; uint64_t layerFlags; XrHandle space; uint32_t viewCount; const void* views; };
struct XrFrameEndInfo { int32_t type; const void* next; int64_t displayTime; int32_t environmentBlendMode; uint32_t layerCount; const XrBase* const* layers; };
struct XrFrameState { int32_t type; void* next; int64_t predictedDisplayTime, predictedDisplayPeriod; uint32_t shouldRender; };
struct XrEventSessionState { int32_t type; const void* next; XrHandle session; int32_t state; int64_t time; };

#define NEXT_FUNCTIONS(X) \
    X(xrDestroyInstance, (XrHandle)) \
    X(xrCreateSession, (XrHandle, const XrSessionCreateInfo*, XrHandle*)) \
    X(xrBeginSession, (XrHandle, const void*)) \
    X(xrDestroySession, (XrHandle)) \
    X(xrPollEvent, (XrHandle, void*)) \
    X(xrWaitFrame, (XrHandle, const void*, XrFrameState*)) \
    X(xrEndFrame, (XrHandle, const XrFrameEndInfo*)) \
    X(xrEnumerateSwapchainFormats, (XrHandle, uint32_t, uint32_t*, int64_t*)) \
    X(xrCreateSwapchain, (XrHandle, const XrSwapchainCreateInfo*, XrHandle*)) \
    X(xrDestroySwapchain, (XrHandle)) \
    X(xrEnumerateSwapchainImages, (XrHandle, uint32_t, uint32_t*, XrSwapchainImageD3D11*)) \
    X(xrAcquireSwapchainImage, (XrHandle, const XrBase*, uint32_t*)) \
    X(xrWaitSwapchainImage, (XrHandle, const XrImageWaitInfo*)) \
    X(xrReleaseSwapchainImage, (XrHandle, const XrBase*)) \
    X(xrCreateReferenceSpace, (XrHandle, const XrReferenceSpaceCreateInfo*, XrHandle*)) \
    X(xrDestroySpace, (XrHandle))

#define DECLARE(name, args) static XrResult (__stdcall *next_##name) args;
NEXT_FUNCTIONS(DECLARE)
static PFN_getProc nextGetProc;

static const int PANEL_WIDTH = 1024, PANEL_HEIGHT = 768, MAX_IMAGES = 8, MAX_LAYERS = 32;

static ID3D11Device* device;
static XrHandle swapchain, viewSpace;
static XrSwapchainImageD3D11 images[MAX_IMAGES];
static uint32_t* panelPixels;
static uint64_t waitCount, endCount;
static int lastLayerCount = -1, lastShouldRender = -1;

static void Log(const char* format, ...) {
    char path[MAX_PATH];
    if (!GetEnvironmentVariableA("XR_PROBE_LOG", path, sizeof path)) return;
    FILE* file = fopen(path, "a");
    if (!file) return;
    SYSTEMTIME now;
    GetLocalTime(&now);
    fprintf(file, "%02d:%02d:%02d.%03d [%lu] ", now.wHour, now.wMinute, now.wSecond, now.wMilliseconds, GetCurrentProcessId());
    va_list args;
    va_start(args, format);
    vfprintf(file, format, args);
    va_end(args);
    fputc('\n', file);
    fclose(file);
}

static bool Mode(const char* wanted) {
    char mode[16] = "log";
    GetEnvironmentVariableA("XR_PROBE_MODE", mode, sizeof mode);
    return strcmp(mode, wanted) == 0;
}

static void DrawPanel() {
    BITMAPINFO info = {};
    info.bmiHeader = { sizeof(BITMAPINFOHEADER), PANEL_WIDTH, -PANEL_HEIGHT, 1, 32, BI_RGB };
    void* bits = nullptr;
    HDC dc = CreateCompatibleDC(nullptr);
    SelectObject(dc, CreateDIBSection(dc, &info, DIB_RGB_COLORS, &bits, nullptr, 0));
    RECT all = { 0, 0, PANEL_WIDTH, PANEL_HEIGHT };
    FillRect(dc, &all, (HBRUSH)GetStockObject(WHITE_BRUSH));
    SelectObject(dc, CreateFontA(110, 0, 0, 0, FW_BOLD, 0, 0, 0, ANSI_CHARSET, 0, 0, ANTIALIASED_QUALITY, 0, "Arial"));
    DrawTextA(dc, "PLEASE STAND BY", -1, &all, DT_CENTER | DT_VCENTER | DT_SINGLELINE);
    GdiFlush();
    panelPixels = (uint32_t*)bits;
    for (int i = 0; i < PANEL_WIDTH * PANEL_HEIGHT; i++) panelPixels[i] |= 0xFF000000;
}

static void CreatePlaceholder(XrHandle session) {
    int64_t formats[64];
    uint32_t formatCount = 0;
    next_xrEnumerateSwapchainFormats(session, 64, &formatCount, formats);
    int64_t format = DXGI_FORMAT_R8G8B8A8_UNORM;
    for (uint32_t i = 0; i < formatCount; i++)
        if (formats[i] == DXGI_FORMAT_R8G8B8A8_UNORM_SRGB) format = formats[i];

    XrSwapchainCreateInfo create = { XR_TYPE_SWAPCHAIN_CREATE_INFO, nullptr, 0, 0x1 | 0x20, format, 1, PANEL_WIDTH, PANEL_HEIGHT, 1, 1, 1 };
    XrResult result = next_xrCreateSwapchain(session, &create, &swapchain);
    Log("placeholder swapchain: result=%d format=%lld", result, (long long)format);
    if (result < 0) { swapchain = 0; return; }

    for (auto& image : images) image = { XR_TYPE_SWAPCHAIN_IMAGE_D3D11_KHR };
    uint32_t imageCount = 0;
    next_xrEnumerateSwapchainImages(swapchain, MAX_IMAGES, &imageCount, images);

    XrReferenceSpaceCreateInfo space = { XR_TYPE_REFERENCE_SPACE_CREATE_INFO, nullptr, 1 /* VIEW */, { 0, 0, 0, 1, 0, 0, 0 } };
    result = next_xrCreateReferenceSpace(session, &space, &viewSpace);
    Log("placeholder space: result=%d images=%u", result, imageCount);
    if (result < 0) viewSpace = 0;
    DrawPanel();
}

static bool PaintPlaceholder() {
    if (!swapchain || !viewSpace) return false;
    XrBase acquire = { XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO };
    uint32_t index = 0;
    if (next_xrAcquireSwapchainImage(swapchain, &acquire, &index) < 0) return false;
    XrImageWaitInfo wait = { XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO, nullptr, 100000000 };
    bool ready = next_xrWaitSwapchainImage(swapchain, &wait) == 0;
    if (ready && index < MAX_IMAGES && images[index].texture) {
        ID3D11DeviceContext* context = nullptr;
        device->GetImmediateContext(&context);
        context->UpdateSubresource(images[index].texture, 0, nullptr, panelPixels, PANEL_WIDTH * 4, 0);
        context->Release();
    }
    XrBase release = { XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO };
    next_xrReleaseSwapchainImage(swapchain, &release);
    return ready;
}

static XrResult __stdcall probe_xrCreateSession(XrHandle instance, const XrSessionCreateInfo* info, XrHandle* session) {
    XrResult result = next_xrCreateSession(instance, info, session);
    device = nullptr;
    for (const XrBase* chain = (const XrBase*)info->next; chain; chain = (const XrBase*)chain->next)
        if (chain->type == XR_TYPE_GRAPHICS_BINDING_D3D11_KHR)
            device = ((const XrGraphicsBindingD3D11*)chain)->device;
    waitCount = endCount = 0;
    lastLayerCount = lastShouldRender = -1;
    Log("xrCreateSession: result=%d d3d11=%d", result, device != nullptr);
    if (result >= 0 && device && !Mode("log")) CreatePlaceholder(*session);
    return result;
}

static XrResult __stdcall probe_xrBeginSession(XrHandle session, const void* info) {
    XrResult result = next_xrBeginSession(session, info);
    Log("xrBeginSession: result=%d", result);
    return result;
}

static XrResult __stdcall probe_xrDestroySession(XrHandle session) {
    Log("xrDestroySession after %llu waits, %llu ends", waitCount, endCount);
    if (swapchain) next_xrDestroySwapchain(swapchain);
    if (viewSpace) next_xrDestroySpace(viewSpace);
    swapchain = viewSpace = 0;
    return next_xrDestroySession(session);
}

static XrResult __stdcall probe_xrPollEvent(XrHandle instance, void* buffer) {
    XrResult result = next_xrPollEvent(instance, buffer);
    const XrEventSessionState* event = (const XrEventSessionState*)buffer;
    if (result == 0 && event->type == XR_TYPE_EVENT_DATA_SESSION_STATE_CHANGED)
        Log("session state -> %d (2 READY, 3 SYNCHRONIZED, 4 VISIBLE, 5 FOCUSED, 6 STOPPING)", event->state);
    return result;
}

static XrResult __stdcall probe_xrWaitFrame(XrHandle session, const void* info, XrFrameState* state) {
    XrResult result = next_xrWaitFrame(session, info, state);
    waitCount++;
    if (result >= 0 && (int)state->shouldRender != lastShouldRender) {
        lastShouldRender = state->shouldRender;
        Log("xrWaitFrame %llu: shouldRender=%u", waitCount, state->shouldRender);
    }
    return result;
}

static XrResult __stdcall probe_xrEndFrame(XrHandle session, const XrFrameEndInfo* info) {
    XrFrameEndInfo end = *info;
    const XrBase* layers[MAX_LAYERS + 1];
    XrCompositionLayerQuad quad;
    bool wanted = Mode("cover") || (Mode("fill") && info->layerCount == 0);
    if (wanted && info->layerCount <= MAX_LAYERS && PaintPlaceholder()) {
        quad = { XR_TYPE_COMPOSITION_LAYER_QUAD, nullptr, 0, viewSpace, 0 /* both eyes */,
                 { swapchain, 0, 0, PANEL_WIDTH, PANEL_HEIGHT, 0 }, { 0, 0, 0, 1, 0, 0, -1.5f }, 1.6f, 1.2f };
        for (uint32_t i = 0; i < info->layerCount; i++) layers[i] = info->layers[i];
        layers[info->layerCount] = (const XrBase*)&quad;
        end.layers = layers;
        end.layerCount = info->layerCount + 1;
    }
    XrResult result = next_xrEndFrame(session, &end);
    endCount++;
    bool changed = (int)info->layerCount != lastLayerCount;
    if (changed || endCount <= 5 || endCount % 450 == 0 || (result < 0 && endCount % 90 == 0)) {
        lastLayerCount = info->layerCount;
        Log("xrEndFrame %llu: app layers=%u sent=%u result=%d", endCount, info->layerCount, end.layerCount, result);
        for (uint32_t i = 0; i < info->layerCount; i++) {
            const XrCompositionLayerProjection* layer = (const XrCompositionLayerProjection*)info->layers[i];
            Log("  layer %u: type=%d flags=%llu views=%u", i, layer->type, layer->layerFlags, layer->type == 35 ? layer->viewCount : 0);
        }
    }
    return result;
}

static XrResult __stdcall probe_xrGetInstanceProcAddr(XrHandle instance, const char* name, PFN_voidFunction* function) {
    XrResult result = nextGetProc(instance, name, function);
    if (result < 0) return result;
#define INTERCEPT(hooked) if (strcmp(name, #hooked) == 0) *function = (PFN_voidFunction)probe_##hooked;
    INTERCEPT(xrCreateSession)
    INTERCEPT(xrBeginSession)
    INTERCEPT(xrDestroySession)
    INTERCEPT(xrPollEvent)
    INTERCEPT(xrWaitFrame)
    INTERCEPT(xrEndFrame)
    return result;
}

static XrResult __stdcall probe_xrCreateApiLayerInstance(const void* createInfo, const XrApiLayerCreateInfo* layerInfo, XrHandle* instance) {
    XrApiLayerCreateInfo forwarded = *layerInfo;
    forwarded.nextInfo = layerInfo->nextInfo->next;
    XrResult result = layerInfo->nextInfo->nextCreateApiLayerInstance(createInfo, &forwarded, instance);
    nextGetProc = layerInfo->nextInfo->nextGetInstanceProcAddr;
    char mode[16] = "log";
    GetEnvironmentVariableA("XR_PROBE_MODE", mode, sizeof mode);
    Log("xrCreateInstance: result=%d mode=%s", result, mode);
    if (result < 0) return result;
#define RESOLVE(name, args) nextGetProc(*instance, #name, (PFN_voidFunction*)&next_##name);
    NEXT_FUNCTIONS(RESOLVE)
    return result;
}

BOOL WINAPI DllMain(HINSTANCE, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) Log("dll loaded");
    return TRUE;
}

extern "C" __declspec(dllexport) XrResult __stdcall xrNegotiateLoaderApiLayerInterface(
    const XrNegotiateLoaderInfo* loader, const char*, XrNegotiateApiLayerRequest* request) {
    Log("negotiate: interface %u-%u, api %llx-%llx", loader->minInterfaceVersion, loader->maxInterfaceVersion, loader->minApiVersion, loader->maxApiVersion);
    request->layerInterfaceVersion = 1;
    request->layerApiVersion = 1ULL << 48; // XR_MAKE_VERSION(1, 0, 0)
    request->getInstanceProcAddr = probe_xrGetInstanceProcAddr;
    request->createApiLayerInstance = probe_xrCreateApiLayerInstance;
    return 0;
}
