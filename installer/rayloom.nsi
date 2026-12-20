; Silent self-extracting container. The user-facing setup is installer/electron.
Unicode True
RequestExecutionLevel user
Name "Rayloom"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\Rayloom"
Icon "${ICONFILE}"
UninstallIcon "${ICONFILE}"
SetCompressor /SOLID lzma
SilentInstall silent
AutoCloseWindow true
ShowUninstDetails nevershow
!include "LogicLib.nsh"
!include "FileFunc.nsh"

Var QuietUninstall
!ifndef UNINSTALL_FIXTURE
Var DataDir
Var CheckPackage
!endif

!ifdef UNINSTALL_FIXTURE
Section
 WriteUninstaller "$EXEDIR\Uninstall.exe"
SectionEnd
!else
Section "Rayloom"
 InitPluginsDir
 ; The payload is identified by release.json hashes. Omit host file times from the archive.
 SetDateSave off
 SetOutPath "$PLUGINSDIR\installer\payload"
 File /r "${RELEASE_ROOT}\*"
 SetOutPath "$PLUGINSDIR\installer\electron"
 File /r "${SOURCE_ROOT}\installer\electron\*"
 SetOutPath "$PLUGINSDIR\installer\setup-host"
 ClearErrors
 CopyFiles /SILENT "$PLUGINSDIR\installer\payload\electron\*.*" "$PLUGINSDIR\installer\setup-host"
 IfErrors setup_failed
 SetOutPath "$PLUGINSDIR\installer"
 ClearErrors
 FileOpen $3 "$PLUGINSDIR\installer\install-request.ini" w
 IfErrors setup_failed
 FileWriteUTF16LE /BOM $3 "[Rayloom]$\r$\n"
 FileClose $3
 WriteINIStr "$PLUGINSDIR\installer\install-request.ini" "Rayloom" "SetupPath" "$EXEPATH"
 ReadRegStr $1 HKCU "Software\Rayloom\Install" "Path"
 ReadRegStr $2 HKCU "Software\Rayloom\Install" "DataDir"
 WriteINIStr "$PLUGINSDIR\installer\install-request.ini" "Rayloom" "InstallDir" "$1"
 WriteINIStr "$PLUGINSDIR\installer\install-request.ini" "Rayloom" "DataDir" "$2"
 ${GetParameters} $0
 StrCpy $CheckPackage "0"
 ${GetOptions} $0 "/CHECKPACKAGE" $1
 ${IfNot} ${Errors}
  StrCpy $CheckPackage "1"
  WriteINIStr "$PLUGINSDIR\installer\install-request.ini" "Rayloom" "Operation" "check-package"
 ${Else}
  ${GetOptions} $0 "/ROLLBACK" $1
  ${IfNot} ${Errors}
   WriteINIStr "$PLUGINSDIR\installer\install-request.ini" "Rayloom" "Operation" "rollback"
  ${Else}
   ${GetOptions} $0 "/PROFILE=" $1
   ${IfNot} ${Errors}
    WriteINIStr "$PLUGINSDIR\installer\install-request.ini" "Rayloom" "SourceProfile" "$1"
   ${EndIf}
  ${EndIf}
 ${EndIf}
 ClearErrors
 ExecWait '"$PLUGINSDIR\installer\setup-host\electron.exe" --log-file="$PLUGINSDIR\installer\setup-chromium.log" "$PLUGINSDIR\installer\electron"' $0
 IfErrors setup_failed
 StrCmp $0 "0" 0 setup_failed
 IfFileExists "$PLUGINSDIR\installer\install-result.ini" 0 setup_failed
 StrCmp $CheckPackage "1" setup_done
 ReadINIStr $INSTDIR "$PLUGINSDIR\installer\install-result.ini" "Rayloom" "InstallDir"
 ReadINIStr $DataDir "$PLUGINSDIR\installer\install-result.ini" "Rayloom" "DataDir"
 ReadINIStr $1 "$PLUGINSDIR\installer\install-result.ini" "Rayloom" "Version"
 StrCmp $INSTDIR "" setup_failed
 StrCmp $DataDir "" setup_failed
 SetOutPath "$INSTDIR"
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 CreateDirectory "$SMPROGRAMS\Rayloom"
 Delete "$SMPROGRAMS\Rayloom\РЈРґР°Р»РёС‚СЊ Rayloom.lnk"
 CreateShortcut "$SMPROGRAMS\Rayloom\Rayloom.lnk" "$INSTDIR\current\Rayloom.exe"
 CreateShortcut "$SMPROGRAMS\Rayloom\Удалить Rayloom.lnk" "$INSTDIR\Uninstall.exe"
 WriteRegStr HKCU "Software\Rayloom\Install" "Path" "$INSTDIR"
 WriteRegStr HKCU "Software\Rayloom\Install" "DataDir" "$DataDir"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rayloom" "DisplayName" "Rayloom"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rayloom" "UninstallString" '"$INSTDIR\Uninstall.exe"'
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rayloom" "InstallLocation" "$INSTDIR"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rayloom" "DisplayVersion" "$1"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rayloom" "Publisher" "Rayloom"
 WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rayloom" "NoModify" 1
 ClearErrors
 Exec '"$INSTDIR\current\Rayloom.exe"'
 IfErrors setup_failed
 Goto setup_done
 setup_failed:
  SetErrorLevel 1
  Abort
 setup_done:
SectionEnd

!endif

Function un.onInit
 StrCpy $QuietUninstall "0"
 IfSilent 0 +2
  StrCpy $QuietUninstall "1"
 SetSilent silent
FunctionEnd

Section "Uninstall"
 InitPluginsDir
 SetOutPath "$PLUGINSDIR"
 File /oname=UninstallDialog.exe "${UNINSTALL_UI}"
 File "${RELEASE_ROOT}\app\shared\locales\en.json"
 File "${RELEASE_ROOT}\app\shared\locales\ru.json"
 StrCmp $QuietUninstall "1" uninstall_confirmed
 ClearErrors
 ExecWait '"$PLUGINSDIR\UninstallDialog.exe" confirm "$INSTDIR"' $0
 IfErrors uninstall_failed
 StrCmp $0 "0" uninstall_confirmed
 Goto uninstall_done

 uninstall_confirmed:
 File "${SOURCE_ROOT}\installer\uninstall.mjs"
 File "${RELEASE_ROOT}\app\shared\install-release.mjs"
 File "${RELEASE_ROOT}\app\shared\portable-release.mjs"
 File "${RELEASE_ROOT}\app\shared\release-paths.mjs"
 File "${RELEASE_ROOT}\app\shared\native-plugin-files.mjs"
 File "${RELEASE_ROOT}\app\shared\build-retention.mjs"
 File "${RELEASE_ROOT}\app\shared\sensor-provider.mjs"
 ClearErrors
 CopyFiles /SILENT /FILESONLY "$INSTDIR\current\app\runtime\node\node.exe" "$PLUGINSDIR"
 IfErrors uninstall_failed
 nsExec::ExecToStack '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\uninstall.mjs" "$INSTDIR"'
 Pop $0
 Pop $1
 StrCmp $0 "2" uninstall_busy
 StrCmp $0 "3" uninstall_startup
 StrCmp $0 "0" 0 uninstall_failed

 ReadRegStr $1 HKCU "Software\Rayloom\Install" "Path"
 StrCmp $1 $INSTDIR 0 uninstall_program_files
 Delete "$SMPROGRAMS\Rayloom\Rayloom.lnk"
 Delete "$SMPROGRAMS\Rayloom\Удалить Rayloom.lnk"
 Delete "$SMPROGRAMS\Rayloom\РЈРґР°Р»РёС‚СЊ Rayloom.lnk"
 RMDir "$SMPROGRAMS\Rayloom"
 DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Rayloom"
 DeleteRegKey HKCU "Software\Rayloom\Install"

 uninstall_program_files:
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
 Goto uninstall_done

 uninstall_busy:
 StrCpy $2 "busy"
 Goto uninstall_error
 uninstall_startup:
 StrCpy $2 "startup"
 Goto uninstall_error
 uninstall_failed:
 StrCpy $2 "failed"
 uninstall_error:
 StrCmp $QuietUninstall "1" +2
  ExecWait '"$PLUGINSDIR\UninstallDialog.exe" $2 "$INSTDIR"'
 SetErrorLevel 1
 Abort

 uninstall_done:
SectionEnd
