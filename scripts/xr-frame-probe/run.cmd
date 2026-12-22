@echo off
rem Usage: run.cmd [log^|fill^|cover] [url]
rem Opens a throwaway Edge profile with the probe loaded. The XR sandbox is off
rem in that window only, so it can load the layer DLL.
setlocal
set "XR_PROBE_MODE=%~1"
if "%XR_PROBE_MODE%"=="" set "XR_PROBE_MODE=log"
set "URL=%~2"
if "%URL%"=="" set "URL=https://immersive-web.github.io/webxr-samples/immersive-vr-session.html"
set "XR_PROBE_LOG=%TEMP%\xr-frame-probe.log"
set "XR_API_LAYER_PATH=%~dp0build"
set "XR_ENABLE_API_LAYERS=XR_APILAYER_SBM_frame_probe"
if not exist "%~dp0build\xr_frame_probe.dll" call "%~dp0build.cmd" || exit /b 1
start "" msedge.exe --disable-features=XRSandbox --user-data-dir="%TEMP%\xr-probe-%XR_PROBE_MODE%" --no-first-run --no-default-browser-check "%URL%"
echo Probe log: %XR_PROBE_LOG%
