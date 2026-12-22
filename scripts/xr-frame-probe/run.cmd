@echo off
rem Usage: run.cmd [plain^|log^|fill^|cover] [url]
rem Opens a throwaway Edge profile with the whole browser sandbox off, so only
rem load pages you trust in it. "plain" skips the probe.
rem --disable-features=XRSandbox is not enough: Edge 159 still runs the XR
rem process in an app container, which cannot load the layer DLL.
setlocal
set "XR_PROBE_MODE=%~1"
if "%XR_PROBE_MODE%"=="" set "XR_PROBE_MODE=log"
set "URL=%~2"
if "%URL%"=="" set "URL=https://immersive-web.github.io/webxr-samples/immersive-vr-session.html"
if not "%XR_PROBE_MODE%"=="plain" (
    set "XR_PROBE_LOG=%TEMP%\xr-frame-probe.log"
    set "XR_API_LAYER_PATH=%~dp0build"
    set "XR_ENABLE_API_LAYERS=XR_APILAYER_SBM_frame_probe"
    if not exist "%~dp0build\xr_frame_probe.dll" call "%~dp0build.cmd" || exit /b 1
    echo Probe log: %TEMP%\xr-frame-probe.log
)
start "" msedge.exe --no-sandbox --user-data-dir="%TEMP%\xr-probe-%XR_PROBE_MODE%" --no-first-run --no-default-browser-check "%URL%"
