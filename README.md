cat > README.md <<'EOF'
# shushary_karta_mest

MVP карты мест Шушар

## Локальный запуск
python3 -m http.server 8000
→ http://localhost:8000

## Сборка контуров домов
python3 scripts/fetch_osm.py F_Здания_Шушары.csv

## Деплой
GitHub Pages: Settings → Pages → Branch: main / root.
EOF
