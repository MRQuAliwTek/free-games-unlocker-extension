<p align="center"><img src="../store/promo-large-1400x560.png" alt="Free Games Unlocker"></p>

# Free Games Unlocker

[English](../README.md) · [Türkçe](README.tr.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · **Português (Brasil)** · [Русский](README.ru.md) · [Polski](README.pl.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [简体中文](README.zh-CN.md)

O Free Games Unlocker enche sua biblioteca automaticamente com o que a Epic Games Store, a Fab, o Steam, a GOG, a IndieGala, o Prime Gaming e o itch.io dão de graça. Você não precisa mais conferir sete lojas toda semana nem clicar em cada oferta.

<p align="center">
  <img src="../store/screenshots/pt_BR/1-one-button.png" width="49%" alt="">
  <img src="../store/screenshots/pt_BR/2-automatic.png" width="49%" alt="">
  <img src="../store/screenshots/pt_BR/4-no-cost.png" width="49%" alt="">
  <img src="../store/screenshots/pt_BR/3-settings.png" width="49%" alt="">
</p>

## O que é adicionado

- **Epic Games Store**: os jogos grátis semanais e diários, além dos títulos e DLCs sempre gratuitos
- **Fab**, o mercado de assets para Unreal Engine e outros motores: ofertas por tempo limitado e todos os outros assets que não custam nada
- **Steam**: jogos e DLCs distribuídos de graça durante uma promoção e que ficam com você para sempre, além de títulos free-to-play
- **GOG**: promoções e os jogos que nunca custam nada
- **IndieGala**: os jogos que ela distribui
- **Prime Gaming**: os jogos incluídos na assinatura Amazon Prime, se você tiver uma
- **itch.io**: jogos pagos com 100% de desconto que o desenvolvedor deixa você manter

Por padrão, adiciona tudo o que não custa nada, o que com o tempo pode somar milhares de títulos. Se você só quer as promoções por tempo limitado, escolha isso nas configurações.

## Como funciona

- A extensão usa as contas em que você já entrou neste navegador. Ela nunca pede sua senha nem a lê.
- É executada quando o navegador abre, depois a cada poucas horas e quando começa uma nova promoção. Depois da instalação, uma página explica o que a extensão usa; a primeira execução começa quando você aceita.
- As lojas são verificadas ao mesmo tempo em segundo plano. As abas só abrem quando necessário, todas em um único grupo. Um único botão inicia ou interrompe tudo.
- A extensão não adiciona nada do Humble Bundle: só avisa quando um jogo é distribuído lá, e quem pega o jogo é você. No início, isso fica desativado, porque o site não permite ferramentas automáticas.

## Instalação

1. Baixe este repositório (**Code → Download ZIP**) e descompacte-o em uma pasta que você vai manter. O navegador carrega a extensão dessa pasta, então não a mova nem a apague depois.
2. Abra `chrome://extensions` (no Edge, `edge://extensions`) e ative o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha a pasta que contém `manifest.json`.
4. No mesmo navegador, entre nas lojas que você usa: [Epic Games Store](https://store.epicgames.com/login), [Fab](https://www.fab.com/), [Steam](https://store.steampowered.com/login/), [GOG](https://www.gog.com/en/#openlogin), [IndieGala](https://www.indiegala.com/login), [Prime Gaming](https://luna.amazon.com/claims/home), [itch.io](https://itch.io/login).
5. A página de configurações abre sozinha e explica o que a extensão usa. Clique em **Aceitar e iniciar** e a primeira execução começa.

Funciona no Chrome, no Edge e em outros navegadores Chromium a partir da versão 116. Os nomes dos botões podem variar um pouco de um navegador para outro.

Para atualizar, substitua os arquivos da pasta pelos novos e clique no botão de recarregar (↻) na página de extensões.

## Como usar

- Depois disso, ela funciona sozinha. Clique no ícone da extensão para ver o que está grátis agora, o que foi adicionado e quando será a próxima verificação.
- **Iniciar tudo** / **Parar tudo** controla todas as lojas juntas; **Iniciar** / **Parar**, ao lado de uma loja, só aquela. **Pausar** interrompe tudo e desativa as execuções automáticas; **Retomar** continua de onde parou. Ao parar, as abas também são fechadas.
- **Executar em segundo plano** pode ser ativado a qualquer momento, até durante uma execução: as abas fecham e o trabalho continua sem incomodar.
- Nas configurações, “O que pegar?” permite escolher entre tudo o que é grátis e só as promoções por tempo limitado. Você também pode desativar lojas, mudar a frequência das verificações e definir limites por execução.
- A extensão está disponível em 44 idiomas. Ela usa o idioma do navegador; você pode escolher outro nas configurações.

### Quando ela precisa de você

A extensão não resolve captchas nem digita senhas. Ela para, mostra **!** no ícone e envia uma notificação.

| O que aconteceu | O que fazer |
|---|---|
| Você não entrou em uma das lojas | Entre na sua conta. A extensão percebe isso e continua sozinha. |
| Captcha em uma página de pagamento | Clique na notificação e resolva-o na aba. O pedido continua ali; a extensão espera 10 minutos. |
| Contrato de licença ou janela de confirmação | Aceite na aba ou ative a aceitação automática nas configurações (desativada por padrão). |
| PIN do controle parental | Digite-o na aba. |
| Verificação do navegador (“Um momento…”) | A extensão espera cerca de um minuto. Se a página não avançar, clique na notificação e conclua a verificação na aba; depois tudo continua sozinho. |
| A Fab recusa a adição (401) | Adicione uma vez à mão qualquer conteúdo gratuito em fab.com para aceitar os termos. |
| Um jogo do Prime exige uma conta vinculada | Abra a página do jogo e vincule uma vez sua conta nessa loja à Amazon. A próxima execução pega o jogo. |
| Um jogo do Prime vem com um código | A janela da extensão mostra o código. Clique em **Resgatar**, digite-o nessa loja e depois clique em **Concluído**. |
| O Humble Bundle está distribuindo um jogo (se você o ativou) | Abra a página e pegue o jogo lá; a extensão deixa isso com você. |

### Configurações

| Configuração | Padrão | Descrição |
|---|---|---|
| O que pegar? | Pegar todos os jogos grátis | A escolha faz diferença na Epic, na Fab, no Steam e na GOG. As outras lojas só envolvem promoções, então nelas as duas opções fazem o mesmo. |
| Executar ao abrir o navegador | Ativado | Inicia todas as plataformas juntas alguns segundos depois que o navegador (ou a primeira janela dele) abre. |
| Intervalo de verificação (horas) | 4 | Também executa sozinha quando começa uma nova promoção. Todas as plataformas executam ao mesmo tempo. |
| Executar em segundo plano | Desativado | Funciona sem abas quando possível. Uma aba que mesmo assim seja necessária fica no grupo de abas recolhido e não vem para a frente. |
| Abas de trabalho | Em um único grupo de abas | Normalmente uma aba só abre quando há algo para adicionar e fecha logo depois. Epic Games, Humble Bundle e o que é grátis por tempo limitado na Fab sempre precisam de uma. A outra opção é “Sem grupo”. |
| Trazer as abas de trabalho para a frente | Desativado | Por padrão elas abrem em segundo plano. Ative para ver o que acontece. |
| Epic: DLCs e complementos gratuitos | Ativado | Os que requerem um jogo base que você não tem são ignorados e tentados de novo depois. |
| Epic: Máximo de itens do catálogo por execução | 15 | O acúmulo de jogos e DLCs gratuitos para sempre é processado neste ritmo. Valores altos podem fazer a Epic pedir captchas. |
| Aceitar automaticamente janelas de acordo e confirmação | Desativado | Janelas da página de pagamento (Epic e Fab), como o contrato de licença de uma editora (EULA) ou a renúncia ao direito de arrependimento da UE, são aceitas por você. Se desativado, a extensão para e pergunta. |
| Fab: Canal | Todos (qualquer motor / formato) | Escolha um se quiser só conteúdos gratuitos para um motor ou formato específico. |
| Steam: Máximo de licenças por execução | 20 | O Steam deixa uma conta adicionar cerca de 30 licenças gratuitas a cada 1,5 hora; a extensão fica em no máximo 25 nesse período e espera 1 hora se atingir o limite. |
| GOG: Pegar promoções | Ativado | A GOG pede isto em troca: quem pega uma promoção aceita e-mails de marketing da GOG e dos parceiros dela. Você pode cancelar os e-mails na sua conta GOG. |
| itch.io: Recursos, ferramentas, quadrinhos e mais | Desativado | Também adiciona recursos para jogos, ferramentas, quadrinhos, livros e trilhas sonoras. Desativado, só jogos. |
| Humble Bundle | Desativado | Desativado no início, porque este site não permite ferramentas automáticas; ativar é decisão sua. A extensão então olha a página da loja uma vez por dia e avisa quando um jogo está grátis. Quem pega o jogo é você. |

## Segurança e privacidade

- Não gasta dinheiro: só faz um pedido se a página de pagamento mostrar um total de 0 ou informar que o item não custa nada.
- Não desbloqueia conteúdo pago nem burla nenhuma proteção. Faz o mesmo que os botões das próprias lojas.
- Nas páginas das lojas, ela lê se você fez login, o nome da sua conta, o que você tem e o texto das páginas de produto e de pagamento. Usa isso só para encher a sua biblioteca e mostrar o resultado a você.
- As configurações, o histórico e o registro ficam neste navegador. Nada é enviado ao desenvolvedor; a extensão só se comunica com os sites das próprias lojas.

Os detalhes estão na [política de privacidade](../PRIVACY.md) (em inglês).

## Bom saber

- Você precisa de uma conta em cada loja que usar. A Fab funciona com a conta da Epic Games; o Prime Gaming, com uma conta Amazon que tenha Prime. As lojas que você não usa podem ser desativadas.
- Só funciona enquanto o navegador está aberto.
- Os catálogos grandes são adicionados aos poucos, sempre com as promoções primeiro. O Steam limita quantas licenças uma conta pode adicionar em pouco tempo.
- Um DLC é ignorado se você não tem o jogo base necessário.
- Na GOG, pegar uma promoção significa aceitar e-mails de marketing da loja e dos parceiros dela. Você pode desativar as promoções.
- O que é sempre gratuito no itch.io só pode ser baixado, não adicionado à biblioteca.

## Licença

[GPL-3.0](../LICENSE)

Este é um projeto independente. Não é afiliado à Epic Games, à Valve, à GOG, à IndieGala, à Amazon, ao itch.io nem ao Humble Bundle e não tem o apoio dessas empresas. Os termos de uso das lojas podem não permitir o resgate automático; você usa a extensão por sua conta e risco.

As notas de desenvolvimento estão no [README em inglês](../README.md#development).
