# Book6 Pro 16" Monitor (Windows)

Aplicativo desktop nativo para Windows (Tauri v2 · Rust + WebView2) dedicado ao monitoramento auditado de preços do **Samsung Galaxy Book6 Pro 16" (Intel Core Ultra X7 358H, 32 GB RAM, 1 TB SSD, Arc B390, ABNT2 — SKU oficial Brasil `NP960XJG-LG1BR`)**.

---

## Baixar e Instalar no Windows 10 / 11

1. Acesse a aba **[Releases](https://github.com/gtpgramiscelli/book6pro-monitor/releases/latest)** deste repositório.
2. Baixe o instalador da versão mais recente:
   - **`Book6 Pro 16 Monitor_*_x64-setup.exe`** (NSIS — recomendado, instala para o usuário atual sem exigir permissão de administrador).
   - **`Book6 Pro 16 Monitor_*_x64_en-US.msi`** (WiX — alternativa em pacote MSI padrão do Windows).
3. Execute o instalador e abra o **Book6 Pro 16" Monitor** pelo Menu Iniciar.

> O Windows 10/11 já inclui o Microsoft Edge WebView2 nativamente; o aplicativo não precisa de Node.js, Python nem navegador externo rodando em segundo plano.

---

## Principais Recursos

- **Sincronização com a Nuvem + Cache Offline**: lê automaticamente os dados públicos auditados (`data/price_history.json`, `data/weekly_summary.json`, `data/latest_status.json`) publicados nas checagens agendadas (`10h` e `18h BRT`, além do resumo semanal às sextas `11h BRT`), mantendo cache local para consulta offline.
- **Visão Geral**:
  - 4 indicadores principais: **Menor Preço Atual (Efetivo)**, **Melhor Parcelado sem Juros** (destacado como preferência), **Menor Histórico** (`R$ 8.254,70`) e **Teto de Compra (+10%)** (`R$ 9.080,17`, com cálculo exato da distância em `R$` e `%`).
  - Gráfico SVG interativo com alternância de séries (*Todas*, *Efetivo c/ cashback*, *Parcelado s/ juros*, *Direto s/ cashback*), faixa verde da Zona de Compra e inspetor de pontos.
  - Tabela de ofertas atuais com abertura em 1 clique no navegador padrão + barra de acesso rápido às 7 lojas e agregadores monitorados.
  - Trilha de auditoria recente validando SKU, estoque e faixa de sanidade (`R$ 5.500`–`R$ 18.000`).
- **Semana (7 Dias)**: resumo executivo da janela `Sáb–Sex`, gráfico diário e tabela dia a dia com selos de proveniência (*Coleta própria*, *Histórico verificado*, *Sem coleta no dia*).
- **Desde o Lançamento**: linha do tempo semanal completa desde **26/08/2026**, tratando semanas sem registro público com transparência (sem zeros ou valores fabricados) e tabela filtrável.
- **Checagem Ao Vivo (Manual)**: consulta em paralelo diretamente pelo seu IP residencial:
  1. **Qual Notebook Comprar** (ofertas e cupons ativos para `NP960XJG-LG1BR`)
  2. **Bench Promos** (menor preço à vista e menor parcelado sem juros)
  3. **Samsung Shop Brasil (API VTEX)** (estoque oficial, Pix à vista e parcelamento máximo sem juros do SKU exato `NP960XJG-LG1BR`)
- **Bandeja do Sistema (System Tray) & Alertas Nativos**:
  - Minimização opcional na bandeja ao fechar a janela, com menu rápido (*Abrir Monitor*, *Sincronizar Nuvem*, *Checar ao Vivo*, *Sair*).
  - Sincronização silenciosa configurável (`Desativado`, `30 min`, `60 min`) com notificações nativas do Windows deduplicadas quando uma oferta entra na **Zona de Compra (≤ +10%)**.
  - Verificação integrada de novas versões no GitHub Releases.

---

## Arquitetura

- **Frontend (`ui/`)**: HTML5 + CSS3 (tema Claro/Escuro adaptativo ao Windows) + ES Modules nativos, sem bundler ou CDN externa — inicialização instantânea e 100% funcional offline no WebView2.
- **Backend (`src-tauri/`)**: Rust + Tauri v2 (`tray-icon`, `tauri-plugin-notification`, `tauri-plugin-opener`, `reqwest` com `rustls-tls`, `tokio`, `regex`, `chrono`).
- **CI/CD (`.github/workflows/`)**:
  - `ci.yml`: valida sintaxe JS (`node --check`) e executa `cargo test` + `cargo check --release` em `windows-latest`.
  - `release-windows.yml`: compila os instaladores `.exe` (NSIS) e `.msi` (WiX) em `windows-latest` e publica automaticamente na aba Releases.

---

## Privacidade

Este repositório e o aplicativo Windows são **100% públicos e livres de dados pessoais**: não contêm endereços de e-mail, credenciais, tokens ou telemetria. Apenas dados públicos de preços do SKU `NP960XJG-LG1BR` são armazenados na pasta `data/`.
