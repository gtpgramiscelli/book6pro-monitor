# Book6 Pro 16" Monitor (Windows · Android · iPhone PWA)

Suíte multiplataforma dedicada ao monitoramento auditado de preços do **Samsung Galaxy Book6 Pro 16" (Intel Core Ultra X7 358H, 32 GB RAM, 1 TB SSD, Arc B390, ABNT2 — SKU oficial Brasil `NP960XJG-LG1BR` / EAN `7892509150347`)**.

---

## Como Instalar

### 1. Windows 10 / 11 (App Nativo — Tauri v2)
1. Acesse **[Releases](https://github.com/gtpgramiscelli/book6pro-monitor/releases/latest)**.
2. Baixe o instalador mais recente:
   - **`Book6.Pro.16.Monitor_*_x64-setup.exe`** (NSIS — recomendado, instala para o usuário atual sem exigir administrador).
   - **`Book6.Pro.16.Monitor_*_x64_en-US.msi`** (WiX — pacote MSI corporativo).
3. Execute o instalador e abra o **Book6 Pro 16" Monitor** pelo Menu Iniciar.

> O Windows 10/11 já inclui o Microsoft Edge WebView2 nativamente — não requer Node.js nem Python.

### 2. Android (App Nativo — `.apk`)
1. Acesse **[Releases](https://github.com/gtpgramiscelli/book6pro-monitor/releases/latest)** no seu celular Android (Android 8.0+).
2. Baixe e instale **`Book6.Pro.16.Monitor_*_android.apk`** (permita instalação a partir do navegador/arquivos se solicitado).
3. Recursos exclusivos do APK nativo:
   - **Checagem Ao Vivo Nativa (5 fontes em paralelo, sem bloqueio CORS)** direto do seu IP brasileiro.
   - **Alertas nativos em 2º plano (Jetpack WorkManager)** com canal de notificação de alta prioridade quando o notebook entrar na **Zona de Compra (≤ +10%)**, à vista ou parcelado sem juros.
   - Abertura inteligente direto nos apps instalados (Mercado Livre, Magalu, Amazon, Inter) ou Chrome Custom Tabs, cópia de cupons com resposta tátil e cache offline local.

### 3. iPhone (iOS Safari) e Android Chrome — Mobile PWA (Zero Instalação de Loja)
1. Abra **[https://gtpgramiscelli.github.io/book6pro-monitor/](https://gtpgramiscelli.github.io/book6pro-monitor/)** no Safari (iPhone) ou Chrome (Android).
2. No **iPhone (Safari)**: toque em **Compartilhar ↑ → Adicionar à Tela de Início**.
3. No **Android (Chrome)**: toque em **Instalar aplicativo** no menu do navegador.
4. Funciona em tela cheia (com suporte a Dynamic Island / Home Indicator), cache offline via Service Worker, gráficos interativos por toque e cópia de cupom em 1 toque.

---

## Principais Recursos (v2.0.0)

- **Sincronização Auditada + Cache Offline**: consome automaticamente os dados públicos em `data/` (`latest_status.json`, `price_history.json`, `weekly_summary.json`) atualizados diariamente às **10h e 18h BRT** (além do resumo semanal às sextas **11h BRT**).
- **Zona de Compra Dinâmica (`≤ +10%`)**: régua visual de proximidade entre o menor histórico auditado (`R$ 8.254,70`), o teto de compra (`R$ 9.080,17`) e a melhor oferta atual (efetiva c/ cashback e parcelada sem juros).
- **Checagem Ao Vivo v2 (5 Fontes Paralelas no Windows e Android)**:
  1. **Qual Notebook Comprar** (todas as lojas listadas, cupons ativos e parcelamento sem juros)
  2. **Bench Promos** (cartões de varejistas com preço à vista, parcelamento e links diretos)
  3. **Samsung Shop Brasil (API VTEX)** (SKU `NP960XJG-LG1BR` + fallback EAN `7892509150347`, estoque oficial, Pix e parcelamento em até 18x s/ juros)
  4. **Inter Shop** (preço direto + percentual de cashback ao vivo, detectando campanhas de 15–21% imediatamente)
  5. **Boletando** (ofertas verificadas via Schema.org JSON-LD com validação de modelo/EAN)
- **Consolidação por Loja & Cópia de Cupons em 1 Toque**: deduplica ofertas entre fontes combinando menor efetivo, melhor parcelamento, cupom copiável, cashback e selos de corroboração.
- **4 Visões Completas**: **Hoje / Visão Geral**, **Semana (7 Dias)**, **Desde o Lançamento (26/08/2026)** e **Checagem Ao Vivo**, em temas **Claro** e **Escuro OLED**.

---

## Arquitetura do Repositório

- `ui/`: Frontend Desktop Windows (HTML5 + CSS3 + ES Modules, zero bundler).
- `src-tauri/`: Backend nativo Windows em Rust + Tauri v2 (`tray-icon`, `single-instance`, `notification`, `opener`, `reqwest` c/ `rustls-tls` + `brotli`).
- `mobile-web/`: Frontend Mobile-First compartilhado (implantado como PWA no GitHub Pages e empacotado nos assets do APK via `WebViewAssetLoader`).
- `android/`: Aplicativo Android nativo em Kotlin (Gradle, `OkHttp`, `Coroutines`, `WebViewAssetLoader`, `SwipeRefreshLayout`, `WorkManager`, testes unitários JVM).
- `.github/workflows/`:
  - `ci.yml`: valida JS (`ui/` + `mobile-web/`), testes/compilação Rust (`windows-latest`) e testes/APK Android (`ubuntu-latest`).
  - `deploy-pages.yml`: publica `mobile-web/` no GitHub Pages automaticamente.
  - `release.yml`: valida consistência de versão entre tag, Rust, Tauri e Android; compila Windows (`.exe`/`.msi`) e Android (`.apk`) em paralelo e publica release unificada com checksums SHA-256.

---

## Privacidade

Este repositório e todos os aplicativos (Windows, Android e PWA) são **100% públicos e livres de dados pessoais**: não contêm e-mails, credenciais, tokens, rastreadores ou telemetria. Apenas dados públicos de preços do SKU `NP960XJG-LG1BR` são armazenados em `data/`.
