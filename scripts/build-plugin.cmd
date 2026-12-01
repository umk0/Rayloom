@echo off
setlocal
cd /d "%~dp0.."
set "LUMEN_ROOT=%CD%"
call "%~dp0native-build-env.cmd"
if errorlevel 1 exit /b %errorlevel%
if /I "%~1"=="hardware-sync" (
    node scripts\compile-launcher.mjs plugins\hardware-sync\RayloomSensorHost.cs core\release\Rayloom-Sensors.exe --sensor-host
    if errorlevel 1 exit /b 1
)
cd /d "%LUMEN_ROOT%\plugins\%~1"
if errorlevel 1 exit /b 1
if /I "%~2"=="--incremental" goto compile
qmake CONFIG-=debug_and_release CONFIG+=release
if errorlevel 1 exit /b %errorlevel%
:compile
rem Regenerate cached Qt resources when switching to SOURCE_DATE_EPOCH builds.
if /I "%~1"=="hardware-sync" (
    jom compiler_rcc_clean
    if errorlevel 1 exit /b 1
)
jom prebuild_json_target
if errorlevel 1 exit /b %errorlevel%
rem Generate Qt metadata after JSON, before parallel compilation.
jom compiler_moc_header_make_all
if errorlevel 1 exit /b %errorlevel%
jom -j 6
exit /b %errorlevel%
