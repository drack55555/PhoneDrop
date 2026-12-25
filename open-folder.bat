@echo off
cd /d "%~dp0"
if not exist "files" mkdir "files"
explorer "%~dp0files"
