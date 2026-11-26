@echo off
rem 双击运行（无参数）时，通过 VBS 以隐藏窗口方式重新启动本脚本，避免黑窗长驻
if not "%~1"=="run" (
  wscript.exe "%~dp0startServer.vbs"
  exit /b
)
chcp 65001 >nul
set "PATH=%~dp0.tools\bun\bun-windows-x64;%~dp0.tools\node\node-v24.9.0-win-x64;%PATH%"
cd /d "%~dp0apps\server"
"%~dp0.tools\bun\bun-windows-x64\bun.exe" "%~dp0build\server\index.js" >> "%~dp0.tools\server.log" 2>&1
