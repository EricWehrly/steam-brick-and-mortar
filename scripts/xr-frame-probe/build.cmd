@echo off
setlocal
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
for /f "usebackq delims=" %%i in (`"%VSWHERE%" -latest -products * -property installationPath`) do set "VS=%%i"
call "%VS%\VC\Auxiliary\Build\vcvars64.bat" >nul || exit /b 1
if not exist "%~dp0build" mkdir "%~dp0build"
cd /d "%~dp0build" || exit /b 1
cl /nologo /LD /EHsc /O2 /W3 /D_CRT_SECURE_NO_WARNINGS "%~dp0probe.cpp" /Fe:xr_frame_probe.dll /link d3d11.lib user32.lib gdi32.lib || exit /b 1
copy /y "%~dp0XR_APILAYER_SBM_frame_probe.json" . >nul
