# ARQCONS — DO PROJECTO À OBRA

Aplicação de demonstração para uma empresa de arquitectura e engenharia, com website público em React/Vite e API administrativa em Express/MongoDB. Os textos, contactos e dados de demonstração devem ser substituídos pelos dados reais da empresa.

## Requisitos

- Node.js 20 ou superior
- MongoDB local ou uma instância MongoDB Atlas

## Estrutura do projecto

```text
3DApp/
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── assets/styles/
│   │   ├── components/
│   │   ├── layouts/
│   │   ├── pages/{Home,About,Services,Portfolio,Contact,Admin}/
│   │   ├── features/{clients,requests,projects,quotations,users}/
│   │   ├── services/
│   │   ├── hooks/
│   │   ├── routes/
│   │   ├── context/
│   │   └── App.jsx
│   └── package.json
├── Backend/
│   └── src/
│       ├── config/
│       ├── controllers/
│       ├── models/
│       ├── routes/
│       ├── middlewares/
│       ├── services/
│       ├── validators/
│       ├── utils/
│       └── app.js
│   ├── uploads/
│   ├── server.js
│   └── package.json
├── package.json
└── README.md
```

- `frontend/src/App.jsx`: composição das páginas e rotas da interface.
- `frontend/src/pages`: áreas de páginas públicas e administrativas.
- `frontend/src/components`: componentes reutilizáveis, organizados por área.
- `frontend/src/features`: módulos funcionais da aplicação.
- `frontend/src/services`: comunicação com a API.
- `frontend/src/assets/styles`: estilos globais e identidade visual.
- `Backend/src/app.js`: configuração da API, middlewares e endpoints.
- `Backend/src/models`: modelos e esquemas MongoDB.
- `Backend/src/scripts`: tarefas executáveis, como a criação inicial do administrador.
- `Backend/server.js`: ligação à base de dados e arranque do servidor.

## Instalação e execução

1. Copie `Backend/.env.example` para `Backend/.env` e configure a ligação MongoDB, o segredo JWT e as credenciais do administrador.
2. Copie `frontend/.env.example` para `frontend/.env` se a API não estiver em `http://localhost:5000/api`.
3. Na raiz, execute `npm install`.
4. Crie o utilizador administrador com `npm run seed:admin`.
5. Carregue o catálogo inicial de serviços com `npm run seed:services`.
6. Inicie a aplicação com `npm run dev`. O website estará em `http://localhost:5173` e a API em `http://localhost:5000`.

O utilizador administrador é criado exclusivamente pelo script de seed; não existe registo público. Defina `CLIENT_ORIGIN` como uma lista separada por vírgulas dos domínios permitidos em produção. Configure Cloudinary para uploads de documentos e imagens. Para notificações por email configure SMTP. Sem esses serviços configurados, pedidos sem anexos e mensagens são guardados no MongoDB, mas as respectivas integrações externas não são executadas.

### Apresentação imersiva do imóvel

A página do projecto apresenta o tour 360° quando existe um compartimento inicial com panorâmica. Sem um tour válido, mostra a apresentação imersiva de imagens: usa as etapas configuradas no projecto ou, na sua ausência, cria perspectivas a partir da capa e das imagens da galeria. A galeria completa continua visível numa secção própria. A antiga demonstração genérica de construção e configuradores já não é apresentada nessa página.

### Tour virtual 360° de projectos

No painel, crie e guarde o projecto para abrir a secção **Tour 360°**. Adicione os pisos, carregue a planta de cada um e guarde a estrutura. Depois, crie os compartimentos, escolha o piso e carregue a imagem panorâmica. Para posicionar um compartimento, abra o editor da planta, seleccione **Posicionar na planta** e clique no local pretendido. Para criar uma seta, abra **Editar setas**, escolha o destino, active **Adicionar seta na imagem** e clique no local da porta; use **Mover** para reposicionar ou o ícone de apagar para remover. Escolha o compartimento inicial e use **Pré-visualizar tour** antes de publicar.

As imagens 360° têm de ser JPG, PNG ou WebP válidos, com proporção exacta 2:1. O servidor rejeita ficheiros acima do limite configurado em `TOUR_IMAGE_MAX_BYTES` (por omissão, 25 MiB), converte-os para WebP comprimido até 4096×2048 e cria uma miniatura. Plantas também são convertidas e recebem miniatura. Configure Cloudinary no backend para guardar as imagens. O tour, os pisos, compartimentos e setas ficam no documento do projecto existente; não é necessária migração. Projectos sem tour mostram a apresentação imersiva baseada nas respectivas imagens. Ao remover uma divisão, piso ou projecto, o backend também remove os assets associados ao tour.

Para validar a API e o processamento localmente, execute `npm test -w platform-backend`; para validar a compilação, execute `npm run build -w platform-frontend`. O Photo Sphere Viewer e os panoramas são carregados apenas quando um projecto publicado tem um compartimento inicial com imagem 360°.

## Deploy (Vercel + Render)

O repositório inclui `vercel.json` para publicar o website e `render.yaml` para criar a API. Ambos os serviços usam o lockfile da raiz do monorepo. O Blueprint usa o plano gratuito do Render; serviços gratuitos podem suspender-se quando inactivos. Antes de começar, tenha uma base de dados MongoDB Atlas acessível pelo serviço Render.

1. No Render, crie um **Blueprint** a partir do repositório e use o `render.yaml`. O comando de build instala também as dependências de desenvolvimento necessárias ao Vite antes de compilar o website. Se o serviço já existir, sincronize o Blueprint ou defina o comando de build como `npm ci --include=dev && npm run build`; o comando configurado directamente no painel do serviço pode substituir o do Blueprint. Configure `MONGODB_URI` com a ligação Atlas, `JWT_SECRET` com um segredo aleatório forte (por exemplo, gere um com `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`) e `CLIENT_ORIGIN` com o domínio exacto do website Vercel. A API remove barras finais e já permite `https://arqcons.vercel.app` em produção; acrescente domínios adicionais separados por vírgulas. O Render fornece automaticamente `PORT`.
2. No Render, configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` e `CLOUDINARY_API_SECRET` para permitir uploads de plantas e imagens 360°. `TOUR_IMAGE_MAX_BYTES` está definido no Blueprint como 26214400 bytes (25 MiB); altere esse valor no `render.yaml` e reimplante para usar outro limite. Não guarde as credenciais Cloudinary no repositório.
3. No Vercel, importe o mesmo repositório e defina o directório raiz como `frontend` (a configuração `frontend/vercel.json` configura a saída SPA). Defina `VITE_API_URL` como o URL público da API Render seguido de `/api` (por exemplo, `https://arqcons-api.onrender.com/api`) e publique.
4. Confirme o domínio de produção atribuído pelo Vercel; se for diferente de `https://arqcons.vercel.app`, actualize `CLIENT_ORIGIN` no Render com esse domínio exacto e aguarde o novo deploy da API. Se houver domínios adicionais, separe-os por vírgulas.
5. Verifique `https://<api-render>/api/health`; a resposta deve indicar `status: "ok"` e `database: "connected"`. Teste também o login, formulários, a criação de um tour com dois pisos e várias divisões, as setas na pré-visualização e a navegação no telemóvel.

O seed do administrador não é executado automaticamente no deploy. Se a base Atlas já contém o administrador, não volte a executá-lo. Caso ainda não exista, execute `npm run seed:admin -w platform-backend` uma única vez num ambiente ligado à mesma base Atlas e defina `ADMIN_NAME`, `ADMIN_EMAIL` e uma palavra-passe única com pelo menos 12 caracteres nesse ambiente. Não guarde segredos em ficheiros versionados nem os envie no chat. Configure Cloudinary e SMTP no Render apenas se for usar uploads e notificações por email.

Para a lista de acesso de rede do Atlas, permita o acesso de saída do Render conforme as opções disponíveis no plano; restringir por IP é preferível. Não use uma lista de acesso aberta sem compreender o risco. As variáveis marcadas `sync: false` no Blueprint devem ser preenchidas no painel do Render e nunca devem ser adicionadas ao repositório. Cloudinary e SMTP são opcionais e podem ser configurados depois no painel do serviço.

### Gestão de utilizadores e acessos

No painel administrativo, utilizadores com o papel **Administrador** podem abrir **Utilizadores** para criar contas, alterar nome, email, papel e palavra-passe, activar ou desactivar o acesso e remover utilizadores. Os papéis disponíveis são Administrador (acesso total), Comercial (clientes, pedidos e propostas) e Gestão de projectos (projectos, imagens e tours).

Uma conta não pode remover ou desactivar a própria sessão, e o sistema impede a remoção do último administrador activo. Alterações de papel ou estado são verificadas em cada pedido autenticado, por isso uma sessão existente perde o acesso imediatamente quando o utilizador é desactivado ou tem o papel alterado.

## Funcionalidades incluídas

- Website responsivo em português com páginas institucionais, serviços, portfólio, contactos e formulário de orçamento em etapas.
- Páginas individuais de projecto com apresentação visual do imóvel, tour virtual 360° opcional e galeria de imagens.
- API REST com autenticação JWT em cookie HttpOnly, papéis de utilizador, limites de tentativas de login, validação, CORS e Helmet.
- Modelos Mongoose para utilizadores, clientes, serviços, projectos, pedidos de orçamento, propostas, notificações e registo de actividade.
- Área administrativa com indicadores reais da API, listagens pesquisáveis e operações de gestão de clientes, pedidos, propostas, projectos e serviços; permite adicionar, editar, publicar e remover projectos e serviços apresentados no website, carregar a imagem de capa e a galeria e pré-visualizar a apresentação do imóvel.
- Upload validado de documentos e imagens para Cloudinary; notificações SMTP opcionais e geração de PDF de propostas.

## Limites do protótipo

Os textos, contactos, projectos de exemplo e imagens são conteúdo ilustrativo. Para apresentar um projecto real, crie-o no painel, carregue uma capa e até 20 imagens (JPG, PNG ou WebP, máx. 10 MB cada) para a galeria, preencha as informações do imóvel e publique-o no portfólio. A página pública apresenta a informação e as imagens do projecto, com tour 360° opcional quando configurado. Antes de produção, configure os serviços externos e o domínio, substitua os dados de demonstração e reveja os fluxos de aprovação, políticas de privacidade, backups e permissões de utilizadores. O painel fornece CRUD básico, não inclui ainda gestão completa de utilizadores nem edição de propostas com linhas detalhadas.
