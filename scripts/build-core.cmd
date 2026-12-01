@echo off
setlocal
cd /d "%~dp0.."
set "LUMEN_ROOT=%CD%"
call "%~dp0native-build-env.cmd"
if errorlevel 1 exit /b %errorlevel%
node scripts\build-mbedtls.mjs
if errorlevel 1 exit /b %errorlevel%
if /I "%~1"=="--tls-only" exit /b 0
cd /d "%LUMEN_ROOT%\core"
if /I "%~1"=="--incremental" goto compile
qmake OpenRGB.pro CONFIG-=debug_and_release CONFIG+=release
if errorlevel 1 exit /b %errorlevel%
:compile
if /I "%~1"=="--exe-only" goto exe_only
jom -j 6
if errorlevel 1 exit /b %errorlevel%
windeployqt --no-translations --no-system-d3d-compiler --no-opengl-sw release\Rayloom-Core.exe
if errorlevel 1 exit /b %errorlevel%
copy /y "%LUMEN_ROOT%\tooling\qt\msvc2022_64\bin\Qt6Core5Compat.dll" release\
if errorlevel 1 exit /b %errorlevel%
copy /y "%LUMEN_ROOT%\tooling\qt\msvc2022_64\bin\Qt6OpenGL.dll" release\
if errorlevel 1 exit /b %errorlevel%
if exist "%LUMEN_ROOT%\downloads\lhwm-wrapper.dll" copy /y "%LUMEN_ROOT%\downloads\lhwm-wrapper.dll" release\
exit /b %errorlevel%
:exe_only
if not exist release\Qt6Core.dll exit /b 2
if not exist release\libusb-1.0.dll exit /b 2
jom -j 6 release\Rayloom-Core.exe
exit /b %errorlevel%
