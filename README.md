# Sistema de Bolão da Mega da Virada (Google Apps Script + Google Sheets + Google Drive)

Sistema web completo e público para coleta de apostas de 6 dezenas (01 a 60), cálculo automático do valor total via Pix com QR Code e Copia e Cola, envio de comprovante único (na hora ou posteriormente) para múltiplos jogos, armazenamento de recibos no Google Drive e conferência automática após o sorteio.

---

## 1. Arquivos Inclusos

- `Codigo.gs` — Backend Google Apps Script (validação de entradas, bloqueio de concorrência com `LockService`, geração de payload EMV Pix, upload de comprovantes no Google Drive, vínculo posterior de comprovante por e-mail e apuração automática de acertos).
- `Index.html` — Interface web pública responsiva (volante de 01 a 60, Surpresinha, fila de até 20 jogos por envio, QR Code Pix dinâmico, anexo de comprovante imediato ou posterior e listagem pública agrupada por participante com e-mail e telefone mascarados).
- `appsscript.json` — Manifesto do projeto com fuso horário `America/Sao_Paulo`, permissões OAuth (`spreadsheets` e `drive`) e configuração de implantação pública.
- `README.md` — Documentação de implantação, configuração e operação.

---

## 2. Preparação da Planilha Google (Google Sheets)

1. Acesse [sheets.google.com](https://sheets.google.com) e crie uma nova planilha (ex.: `Bolão Mega da Virada 2026`).
2. Renomeie a primeira aba para **`Apostas`** e preencha a linha 1 (colunas **A** até **G**) com os cabeçalhos exatos:

| Coluna A | Coluna B | Coluna C | Coluna D | Coluna E | Coluna F | Coluna G |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `Data/Hora` | `Nome` | `E-mail` | `Telefone` | `Números` | `Status` | `Comprovante` |

3. Crie uma segunda aba chamada **`Config`** com os cabeçalhos `Chave` (coluna A) e `Valor` (coluna B) e preencha as linhas abaixo:

| Chave (Coluna A) | Valor (Coluna B) | Descrição |
| :--- | :--- | :--- |
| `PIX_CHAVE` | `sua-chave-pix@exemplo.com` | Chave Pix do responsável (e-mail, CPF, CNPJ, telefone com DDD ou chave aleatória). |
| `PIX_NOME` | `Nome do Responsavel` | Nome do recebedor exibido no Pix (máx. 25 caracteres sem acentos especiais). |
| `PIX_CIDADE` | `IMPERATRIZ` | Cidade do recebedor (máx. 15 caracteres). |
| `PIX_VALOR` | `10.00` | Valor unitário de **1 jogo** (ex.: `10.00`). O sistema multiplica automaticamente pela quantidade de jogos escolhidos. |
| `PIX_PAYLOAD` | *(deixe vazio)* | Opcional: cole aqui um código *Pix Copia e Cola* fixo gerado no app do seu banco caso prefira usar payload estático fixo. |
| `NUMEROS_SORTEADOS` | *(deixe vazio até o sorteio)* | Após o sorteio, preencha os 6 números separados por vírgula, espaço ou traço (ex.: `04, 12, 27, 35, 48, 59`). |

> **Observação:** Caso as abas `Apostas` ou `Config` não existam, o próprio `Codigo.gs` as cria automaticamente na primeira execução.

---

## 3. Implantação no Google Apps Script

1. Na planilha, acesse **Extensões > Apps Script**.
2. No arquivo padrão (`Código.gs`), apague o conteúdo existente e cole o conteúdo de **`Codigo.gs`**.
3. No painel esquerdo (**Arquivos**), clique no botão **`+` > HTML**, nomeie exatamente como **`Index`** (será criado `Index.html`) e cole o conteúdo de **`Index.html`**.
4. *(Opcional)* No menu lateral esquerdo, clique em **Configurações do projeto** (engrenagem), marque **Mostrar o arquivo de manifesto "appsscript.json" nos arquivos**, abra `appsscript.json` e substitua pelo conteúdo de **`appsscript.json`**.
5. Clique em **Salvar** (`Ctrl + S`).

### Autorização OAuth (Obrigatório antes da publicação)
1. Na barra superior do editor do Apps Script, selecione a função **`getOrCreateReceiptsFolder`** no seletor de funções e clique em **Executar**.
2. Clique em **Revisar permissões**, selecione a conta Google proprietária da planilha, clique em **Avançado > Acessar projeto (não seguro)** e confirme em **Permitir**.
3. Confirme no log de execução que não houve erro e verifique que a pasta `Bolao_Mega_Da_Virada_Comprovantes` foi criada no seu Google Drive.

### Publicação como App da Web
1. Clique em **Implantar > Nova implantação**.
2. Clique na engrenagem ao lado de *Selecionar tipo* e escolha **App da Web**.
3. Preencha:
   - **Descrição:** `Versão 1 - Bolão Mega da Virada`
   - **Executar como:** **Eu** *(conta proprietária da planilha e do Drive)*
   - **Quem tem acesso:** **Qualquer pessoa**
4. Clique em **Implantar** e copie a **URL do App da Web** gerada para enviar aos participantes.

> **Sempre que alterar o código:** vá em **Implantar > Gerenciar implantações > Editar (ícone de lápis) > Versão: Nova versão > Implantar**. Editar a implantação existente mantém o mesmo link público.

---

## 4. Guia de Uso — Participantes

1. **Identificação:** informar **Nome** (obrigatório), **E-mail** (obrigatório — usado para agrupar seus jogos e vincular comprovantes) e **Telefone com DDD** (opcional).
2. **Montagem de 1 ou vários jogos:**
   - Selecione 6 números no volante (ou clique em **Surpresinha**).
   - Para registrar apenas 1 jogo, clique direto em **Enviar Jogo(s)**.
   - Para registrar vários jogos de uma vez (até 20 por envio), clique em **+ Adicionar Jogo à Lista** após montar cada jogo. A fila exibirá todos os jogos preparados e o painel do Pix atualizará automaticamente o valor total (`quantidade × valor unitário`) e o QR Code.
3. **Pagamento e envio de comprovante (na hora ou depois):**
   - Escaneie o **QR Code Pix** ou use **Copiar Chave** / **Copiar Copia e Cola**.
   - Anexe **1 único comprovante** (JPG, PNG, WEBP ou PDF até 5 MB) no momento do cadastro — ele será vinculado automaticamente a todos os jogos enviados no lote.
   - Caso prefira pagar e enviar depois, utilize a seção **2. Enviar Comprovante Depois** informando o **mesmo e-mail** cadastrado: o comprovante será vinculado automaticamente a todos os jogos daquele e-mail.
   - Se o participante enviar novos jogos posteriormente usando o **mesmo e-mail**, o sistema vincula automaticamente o comprovante já enviado anteriormente.
4. **Transparência pública:** todos os jogos enviados aparecem agrupados por participante com e-mail e telefone parcialmente mascarados (ex.: `jo***@email.com` e `(99) 9****-1234`) por privacidade.

---

## 5. Guia de Uso — Organizador (Administração e Conferência)

- **Conferência de comprovantes:** na aba `Apostas`, a coluna **G (`Comprovante`)** contém o link direto do arquivo salvo na pasta `Bolao_Mega_Da_Virada_Comprovantes` no Google Drive.
- **Encerramento automático de apostas:** para bloquear novos envios após uma data/hora limite, edite a constante `DEADLINE_ISO` no topo de `Codigo.gs` (ex.: `const DEADLINE_ISO = '2026-12-31T14:00:00-03:00';`) e publique uma nova versão.
- **Apuração após o sorteio:**
  1. Abra a aba **`Config`** na planilha.
  2. Na linha **`NUMEROS_SORTEADOS`**, digite os 6 números sorteados separados por vírgula, espaço ou traço (ex.: `04, 12, 27, 35, 48, 59`).
  3. Na página pública, clique em **Atualizar Tudo** (ou recarregue a página): o sistema exibirá as bolas sorteadas, o placar geral de acertos (**Sena**, **Quina**, **Quadra**, 3, 2 e 1 acerto) e destacará em verde os números acertados em cada jogo.

---

## Licença

Este projeto está licenciado sob a licença MIT. Consulte o arquivo [LICENSE](LICENSE) para mais detalhes.
