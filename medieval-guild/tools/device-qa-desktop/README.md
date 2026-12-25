# Device QA Windows launcher (preparation)
Requires Windows, .NET 8 SDK and Microsoft Edge WebView2 Runtime.
No executable has been built or tested. Dashboard entry is provisional pending MUSE consolidation.
Place only reviewed dashboard assets in the published application's assets directory, preserving tools/ and src/ relative paths. Do not copy the entire repository or unreviewed HTML. Entry: assets/tools/device-qa-dashboard.html.
Build on Windows: dotnet publish DeviceQaDesktop.csproj -c Release -r win-x64 --self-contained true
The launcher uses a local virtual HTTPS host, blocks external top-level navigation and new windows, denies permission requests and exposes no native host objects. This is not a network sandbox; review all assets and enforce resource/network policy before release. No native device telemetry or hardware attestation is provided.
Release gates: approved single dashboard, dependency audit, Windows build and launch, local module imports, JSON export, navigation and permission tests, real device measurement, independent QA.
