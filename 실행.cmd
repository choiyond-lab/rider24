@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 가 필요합니다. https://nodejs.org 에서 LTS 를 설치한 뒤 다시 실행하세요.
  pause
  exit /b 1
)
echo 라이더 24시 — 이 창을 닫으면 게임 서버가 꺼집니다.
node "%~dp0서버.js" %*
pause
