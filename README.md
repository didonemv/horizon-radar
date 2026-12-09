# horizon-radar

O **Radar de ideias** do Horizon TV (tema Metro): casos reais de gente que construiu algo com IA, o resultado e uma ideia de renda passiva derivada. Atualizado uma vez por dia por uma tarefa agendada; a TV só lê `radar.json`.

- `cases.json`: o que a rotina escreve (texto em português).
- `build.mjs`: confere o arquivo e gera `radar.json` com o QR code de cada fonte. `node build.mjs` (ou `--check`).
- `history.json`: links já mostrados (um caso não volta antes de 30 dias).
- Link que a TV lê: `https://raw.githubusercontent.com/didonemv/horizon-radar/main/radar.json`

## Regra fixa: nada pessoal

Este repositório é **público**. Ele guarda só fatos públicos sobre casos públicos, cada um com link da fonte.
Nunca entra aqui: nomes de quem usa a TV, cidade, endereço, IP, nome ou serial de aparelho, e-mail, telefone, senha, token, nada do projeto Horizon além deste radar. O `build.mjs` recusa campos fora do formato e textos que pareçam e-mail, IP, telefone ou credencial.

## News (manchetes)

O capítulo **News** do Metro mostra as manchetes de g1, globo.com, CNN Brasil e UOL Notícias.
- `news/build_news.mjs` lê o RSS (ou a capa, no globo.com) e gera `news.json`: título, link, hora, foto do próprio site e o QR do link. Só manchetes públicas.
- `.github/workflows/news.yml` roda a cada 30 min e publica o arquivo no branch `news` (um commit só, substituído a cada vez; o `main` não ganha commits).
- Link que a TV lê: `https://raw.githubusercontent.com/didonemv/horizon-radar/news/news.json`

## Radar Tributário

Outro assunto do Radar: notícias tributárias para quem trabalha com contabilidade (o destaque do dia, mais 3 a 5 notícias) e os próximos prazos da agenda tributária federal. Cada TV escolhe um assunto no menu do Metro ("Radar") e baixa só o arquivo dele.
- `trib/cases.json`: o que a rotina diária escreve.
- `trib/build_trib.mjs`: confere o arquivo e gera `trib/radar.json` com o QR de cada fonte. `node trib/build_trib.mjs` (ou `--check`).
- `trib/history.json`: links já mostrados (uma notícia não volta antes de 7 dias).
- Link que a TV lê: `https://raw.githubusercontent.com/didonemv/horizon-radar/main/trib/radar.json`
