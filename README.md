# OC Energy — painel de energia

Painel web da **OC Energy** para acompanhar o consumo de energia de uma instalação
em duas visões que não se misturam:

- **Histórico CCEE**: a medição oficial consolidada pela CCEE, a mesma usada no
  faturamento. Mostra consumo em ponta e fora de ponta, demanda, excedente reativo e a
  previsão de consumo do mês.
- **Tempo real**: leituras do multimedidor via Modbus, a cada ~2 s. Mostra potência,
  tensões, correntes e fator de potência, e projeta a demanda do intervalo de 15 minutos
  antes de ele fechar, para dar tempo de cortar carga e evitar multa por ultrapassagem.

Este repositório contém o **dashboard em Angular**. Em produção ele faz parte de um sistema
hospedado numa VPS, junto com uma API em Python e um banco de dados SQL (veja
[Arquitetura](#arquitetura)).

**Demonstração online:** https://gustavoareis.github.io/ocenergy-dashboard/ (dados
simulados a partir dos arquivos de exemplo).

![Histórico CCEE, mês atual](docs/screenshots/ccee-mes.png)

| Histórico CCEE, ano | Tempo real |
| --- | --- |
| ![Histórico CCEE, ano](docs/screenshots/ccee-ano.png) | ![Tempo real](docs/screenshots/tempo-real.png) |

## Como rodar

Requisitos: Node 22.22+, 24.15+ ou 26+ (exigência do Angular 22) e npm.

```bash
npm install
npm start            # http://localhost:4200
```

| Script | O que faz |
| --- | --- |
| `npm start` | servidor de desenvolvimento com recarga automática |
| `npm run build` | build de produção em `dist/ocenergy-dashboard` |
| `npm run typecheck` | checagem de tipos, incluindo variáveis e parâmetros não usados |
| `npm run format` / `format:check` | formata ou confere a formatação com Prettier |

Sem configuração, o painel abre em **modo demonstração** (veja abaixo).

### Deploy da demonstração

Cada push na `main` publica a demonstração no GitHub Pages pelo workflow
[`deploy.yml`](.github/workflows/deploy.yml), que também pode ser disparado à mão na aba
Actions. O workflow:

1. instala as dependências com `npm ci` (Node 24);
2. confere a formatação e os tipos, e para se algo falhar;
3. gera o build com o `base href` do Pages (`/ocenergy-dashboard/`);
4. copia `index.html` para `404.html`, para que links diretos como `/ccee?periodo=ano`
   abram o app em vez de um erro 404;
5. publica a pasta `dist/ocenergy-dashboard/browser`.

Em produção o dashboard roda na VPS, junto da API; o Pages serve só a demonstração.

## Páginas

| Rota | Fonte | Para quem |
| --- | --- | --- |
| `/ccee` (inicial) | CCEE, consolidado com atraso | quem cuida do contrato e da fatura |
| `/tempo-real` | Modbus, a cada leitura | quem opera a instalação |

**Histórico CCEE**

- Filtro de período: mês atual, ano ou últimos 12 meses. Ele fica na URL
  (`/ccee?periodo=ano`, `mes` ou `12m`), então dá para compartilhar o link de uma visão.
- Indicadores: consumo ativo (ponta e fora de ponta), demanda máxima com ultrapassagens,
  reativo excedente (indutivo e capacitivo) e média diária.
- Demanda: intervalos de 15 min no mês; nas visões longas, a maior demanda de cada dia.
- Consumo diário em ponta e fora de ponta, com média móvel de 7 dias.
- Consumo do mês acumulado dia a dia, com previsão até o fim do mês e os meses anteriores
  para comparar o ritmo.
- Excedente reativo por hora no mês, e por dia nas visões longas.

**Tempo real**

- Potência instantânea e a curva dos últimos 10 minutos.
- Demanda projetada do intervalo de 15 min corrente contra a contratada e o limite com
  tolerância, com aviso antes de o intervalo fechar acima do limite.
- Tensões de linha, correntes por fase, fator de potência e energia acumulada.
- Hoje: demanda a cada 15 min (o intervalo em andamento aparece tracejado), fator de
  potência ao longo do dia e lista de eventos (ultrapassagens, tolerância, FP baixo e
  quedas de comunicação, com intervalos seguidos agrupados).

O menu lateral mostra o status de cada fonte ao lado da página correspondente e o resumo
do contrato. Ele pode ser recolhido pelo botão no topo ou pela tecla `[`, e a escolha
fica salva no navegador.

## Arquitetura

Em produção, tudo roda numa VPS. A API em Python é a única peça que fala com as fontes
externas: ela busca a medição na API da CCEE, lê o multimedidor via Modbus, grava os dados
no banco SQL e serve o dashboard.

```mermaid
flowchart LR
  CCEE[API da CCEE]
  MED[Multimedidor<br/>Modbus]

  subgraph VPS
    API[API Python]
    DB[(Banco SQL)]
    WEB[Dashboard Angular<br/>arquivos estáticos]
  end

  CCEE -->|medição consolidada| API
  MED -->|leituras| API
  API <-->|grava e consulta| DB
  WEB -->|HTTP: intervalos de 15 min| API
  API -->|WebSocket: leituras ao vivo| WEB
  U[Navegador] --> WEB
```

| Camada | Papel |
| --- | --- |
| Dashboard Angular (este repositório) | interface: as duas páginas, cálculos de exibição e alertas |
| API Python | coleta da CCEE e do Modbus, persistência e endpoints para o dashboard |
| Banco SQL | histórico de intervalos da CCEE e das leituras do multimedidor |
| VPS | hospeda a API, o banco e o build estático do dashboard |

### Dentro do dashboard

```mermaid
flowchart LR
  A1[API Python<br/>HTTP] -->|consulta periódica| CS[CceeService]
  A2[API Python<br/>WebSocket] -->|leitura a cada ~2 s| MS[ModbusService]
  CS --> ES[EnergyStore]
  MS --> RS[RealtimeStore]
  MS -. energia ainda não consolidada<br/>só como aviso .-> ES
  ES --> P1[Página Histórico CCEE]
  RS --> P2[Página Tempo real]
```

- **A CCEE é a fonte oficial.** Os totais da página CCEE usam só dados consolidados, para
  bater com a fatura. O que o Modbus mediu depois do último dado consolidado aparece como
  um aviso ("O Modbus já mediu mais 71 kWh…") e não entra nos totais.
- **O Modbus integra a potência em janelas de 15 min**, como o medidor de faturamento.
  Se a conexão começa no meio de uma janela, o trecho anterior é extrapolado pela média
  observada.
- **A previsão do mês** soma ao consolidado a média dos últimos 28 dias para cada tipo de
  dia (útil, sábado, domingo).

### Regras aplicadas

Definidas em [`tariff.ts`](src/app/core/domain/tariff.ts) e no contrato em
[`feed.config.ts`](src/app/core/config/feed.config.ts):

| Regra | Valor |
| --- | --- |
| Horário de ponta | dias úteis, das 18h às 21h |
| Tolerância de ultrapassagem | 5% sobre a demanda contratada |
| Fator de potência de referência | 0,92 |
| Excedente reativo indutivo | apurado das 6h às 24h |
| Excedente reativo capacitivo | apurado das 0h às 6h |
| Cálculo do excedente | `kWh × (0,92 / FP − 1)` quando FP < 0,92 |

## Ligando à API

O dashboard não acessa a CCEE nem o multimedidor diretamente: os dois endereços abaixo são
endpoints da API Python. A configuração fica em
[`src/app/core/config/feed.config.ts`](src/app/core/config/feed.config.ts):

| Campo | Para quê |
| --- | --- |
| `cceeApiUrl` | endpoint da API que devolve a medição consolidada da CCEE |
| `cceePollMs` | intervalo entre consultas (padrão 60 s) |
| `modbusWsUrl` | WebSocket da API que repassa as leituras do multimedidor |
| `modbusTickMs` | período de leitura simulado no modo demonstração |
| `staleAfterMs` | tempo sem leitura até o feed ser marcado como atrasado |
| `meters` | medidores disponíveis no seletor |
| `contract` | demanda contratada (kW), tolerância e FP de referência |

**CCEE**: `GET {cceeApiUrl}?meter=MED001&from=<epoch ms>&to=<epoch ms>` devolvendo os
intervalos de 15 min. `kvarh` negativo indica energia capacitiva.

```json
[
  { "t": 1764543600000, "kwh": 9.6, "kvarh": 3.1, "kw": 38.4, "ponta": true }
]
```

**Modbus**: o painel abre `{modbusWsUrl}?serial=OC0001` e a API envia uma leitura por
mensagem. Potência e demanda em W, energia em kWh.

```json
{
  "serial": "OC0001", "t": 1764543612000,
  "vab": 220.5, "vbc": 219.8, "vca": 221.2,
  "ia": 45.2, "ib": 43.8, "ic": 44.5,
  "ptot": 9250, "dem": 8900, "eptotFwd": 1250.5, "pf": 0.98
}
```

Se o WebSocket cair, o painel tenta reconectar a cada 5 s e registra a queda e a volta na
lista de eventos.

### Modo demonstração

Com `cceeApiUrl` e `modbusWsUrl` vazios, os dados são gerados no navegador a partir dos
arquivos de exemplo em [`public/data`](public/data):

- `ccee_metering_demo.csv`: o perfil horário médio desse arquivo gera 12 meses de
  intervalos de 15 min, com sazonalidade, fins de semana, partidas de motor e episódios de
  fator de potência baixo. A semente é fixa, então o histórico se repete entre recargas.
- `modbus_metering_OC0001.csv`: serve de base para as leituras ao vivo simuladas.

O menu mostra o aviso "Demonstração" enquanto alguma das fontes estiver simulada.

## Estrutura

```text
src/
├── app/
│   ├── app.ts / app.html / app.scss    shell: menu lateral e área de conteúdo
│   ├── app.routes.ts                   /ccee (inicial) e /tempo-real
│   ├── app.config.ts                   HTTP, rotas com View Transitions, locale pt-BR
│   ├── core/
│   │   ├── config/feed.config.ts       URLs das fontes, medidores e contrato
│   │   ├── domain/                     modelos e regras tarifárias
│   │   ├── data/                       feeds CCEE e Modbus, gerador da demonstração
│   │   └── state/                      stores com signals (histórico e tempo real)
│   ├── features/
│   │   ├── ccee/                       página Histórico CCEE e seus gráficos
│   │   └── realtime/                   página Tempo real, faixa ao vivo e gráficos
│   └── shared/
│       ├── charts/                     diretiva ECharts e tema dos gráficos
│       └── ui/                         painel ampliável e contador animado
├── styles/                             tokens da marca, base global e peças do painel
└── types/                              declarações de tipos externos
public/
├── brand/                              logos da OC Energy
└── data/                               CSVs de exemplo do modo demonstração
docs/screenshots/                       imagens deste README
```

## Decisões de design

- **Identidade da marca**: azul-marinho com o filete verde-limão do logo, em IBM Plex Sans
  fina como o logotipo. O filete vira o medidor de demanda na página de tempo real e marca
  a página ativa no menu.
- **Cores dos gráficos** validadas para daltonismo contra o fundo escuro: ciano (fora de
  ponta, indutivo), limão (ponta, mês atual) e rosa (capacitivo). Vermelho só para
  ultrapassagem.
- **Movimento só em resposta a uma ação**: os números contam até o valor novo ao trocar de
  período, os gráficos se desenham ao carregar, as páginas trocam com uma transição curta e
  o menu desliza ao recolher. Tudo é desligado quando o sistema pede movimento reduzido.
- **Acessibilidade**: foco visível, rótulos para leitores de tela nos medidores e status,
  eventos com ícone e texto além da cor, layout responsivo até celular.

## Stack

- **Dashboard (este repositório)**: Angular 22 (standalone, signals, zoneless), ECharts 6
  com importação modular, SCSS e Prettier.
- **Backend**: API em Python e banco de dados SQL.
- **Infraestrutura**: VPS hospedando a API, o banco e o build estático do dashboard.

## Próximos passos

- Apontar `cceeApiUrl` e `modbusWsUrl` para os endpoints da API Python em produção.
- Cadastrar os demais medidores e o contrato real de cada um.
- Testes unitários para as regras de [`tariff.ts`](src/app/core/domain/tariff.ts) e para
  a previsão do mês.
- Visão em tabela dos gráficos para leitores de tela e exportação em CSV.
