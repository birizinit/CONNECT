@echo off
chcp 65001 >nul 2>&1
title CONNECT - Lar Plasticos
cd /d "%~dp0"

echo.
echo  ========================================
echo   CONNECT Lar Plasticos
echo   Servidor local (Vercel)
echo  ========================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo [ERRO] Node.js nao encontrado.
    echo Baixe em: https://nodejs.org
    pause
    exit /b 1
)

if not exist "node_modules\vercel" (
    echo Instalando dependencias...
    call npm install --no-fund --no-audit
    if errorlevel 1 (
        echo [ERRO] Falha no npm install.
        pause
        exit /b 1
    )
    echo.
)

if not exist ".env" (
    echo.
    echo [AVISO] Arquivo .env nao encontrado.
    echo Copie .env.example para .env e preencha as chaves da API.
    echo.
)

echo Abrindo http://localhost:3000
echo Para parar: feche esta janela ou Ctrl+C
echo.

call npm run dev

pause
