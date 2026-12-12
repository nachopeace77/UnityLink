; Instalador de UnityLink para Windows (Inno Setup 6)
#define AppVer GetEnv("UNITYLINK_VERSION")
#if AppVer == ""
  #define AppVer "1.1.0"
#endif

[Setup]
AppId={{6A1B7E52-3C1D-4B8E-9E52-5D0A6F2E7C11}
AppName=UnityLink
AppVersion={#AppVer}
AppPublisher=Peace Audio Labs
AppPublisherURL=https://www.peaceaudiolabs.com
DefaultDirName={commonpf64}\Peace Audio Labs\UnityLink
DisableDirPage=yes
DisableProgramGroupPage=yes
OutputDir=..\dist
; Nombre fijo (sin la versión) para que el link /releases/latest/download/... nunca cambie.
OutputBaseFilename=UnityLink-Windows-Setup
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
PrivilegesRequired=admin
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
UninstallDisplayName=UnityLink
SetupIconFile=assets\unitylink.ico
WizardImageFile=assets\plugin_wizard.bmp
WizardSmallImageFile=assets\wizard_small.bmp
WizardImageStretch=no
WizardImageAlphaFormat=none

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "..\build\UnityLink_artefacts\Release\VST3\UnityLink.vst3\*"; DestDir: "{commoncf64}\VST3\UnityLink.vst3"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\build\UnityLink_artefacts\Release\Standalone\UnityLink.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{commonprograms}\UnityLink"; Filename: "{app}\UnityLink.exe"
