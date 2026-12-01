@echo off
rem Called from the Rayloom root under the build entry point's setlocal.
if not defined RAYLOOM_VS_ROOT set "RAYLOOM_VS_ROOT=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools"
call "%RAYLOOM_VS_ROOT%\VC\Auxiliary\Build\vcvarsall.bat" x64
if errorlevel 1 exit /b %errorlevel%
set "PATH=%CD%\tooling\qt\msvc2022_64\bin;%CD%\tooling\jom;%PATH%"
rem Give rcc the snapshot time for resources copied into a fresh source tree.
if defined SOURCE_DATE_EPOCH exit /b 0
for /f %%T in ('node -p "Date.parse(require('./docs/sources.lock.json').snapshotDate) / 1000"') do set "SOURCE_DATE_EPOCH=%%T"
if not defined SOURCE_DATE_EPOCH exit /b 1
if "%SOURCE_DATE_EPOCH%"=="NaN" exit /b 1
exit /b 0
