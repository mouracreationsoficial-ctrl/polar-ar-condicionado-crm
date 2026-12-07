-- =====================================================================
-- Dados iniciais: segmentos prioritários (CNAE 2.3), configurações da
-- empresa, modelos de orçamento e respostas rápidas.
-- Nenhum preço é inventado: os modelos vêm com valores 0 para a Polar definir.
-- =====================================================================

insert into public.segmentos (codigo, nome, peso, ordem) values
  ('hospitais',          'Hospitais e atenção à saúde',     30, 1),
  ('supermercados',      'Supermercados',                    28, 2),
  ('industrias',         'Indústrias',                       26, 3),
  ('centros_comerciais', 'Centros comerciais e imóveis',     26, 4),
  ('hoteis',             'Hotéis e pousadas',                25, 5),
  ('clinicas',           'Clínicas e consultórios',          24, 6),
  ('laboratorios',       'Laboratórios',                     24, 7),
  ('escolas',            'Escolas e faculdades',             22, 8),
  ('academias',          'Academias',                        22, 9),
  ('condominios',        'Condomínios',                      20, 10),
  ('restaurantes',       'Restaurantes e alimentação',       18, 11),
  ('escritorios',        'Escritórios comerciais',           16, 12),
  ('lojas',              'Lojas e comércio',                 14, 13),
  ('grandes_espacos',    'Grandes espaços (eventos, templos, cinemas)', 18, 14);

insert into public.segmento_cnaes (prefixo, segmento) values
  -- Saúde
  ('8610', 'hospitais'), ('871', 'hospitais'),
  ('86305', 'clinicas'), ('8650', 'clinicas'), ('8660', 'clinicas'), ('8690', 'clinicas'), ('7500', 'clinicas'),
  ('8640', 'laboratorios'),
  -- Hospedagem e alimentação
  ('5510', 'hoteis'), ('5590', 'hoteis'),
  ('5611', 'restaurantes'), ('5612', 'restaurantes'), ('5620', 'restaurantes'),
  -- Educação e academias
  ('85', 'escolas'), ('9313', 'academias'),
  -- Imóveis e condomínios
  ('8112', 'condominios'), ('6822', 'centros_comerciais'), ('6810', 'centros_comerciais'),
  -- Comércio
  ('4711', 'supermercados'), ('4712', 'supermercados'),
  ('47', 'lojas'), ('45', 'lojas'),
  -- Escritórios e serviços
  ('6911', 'escritorios'), ('6912', 'escritorios'), ('6920', 'escritorios'), ('7020', 'escritorios'),
  ('711', 'escritorios'), ('6821', 'escritorios'), ('64', 'escritorios'), ('65', 'escritorios'),
  ('66', 'escritorios'), ('731', 'escritorios'), ('62', 'escritorios'), ('63', 'escritorios'),
  ('8211', 'escritorios'), ('8219', 'escritorios'), ('8220', 'escritorios'), ('8411', 'escritorios'),
  -- Grandes espaços
  ('8230', 'grandes_espacos'), ('9491', 'grandes_espacos'), ('5914', 'grandes_espacos'), ('9001', 'grandes_espacos');

-- Indústrias de transformação: divisões 10 a 33 do CNAE.
insert into public.segmento_cnaes (prefixo, segmento)
select lpad(d::text, 2, '0'), 'industrias' from generate_series(10, 33) d;

insert into public.configuracoes (chave, valor) values
  ('empresa', jsonb_build_object(
     'nome', 'Polar Ar Condicionado',
     'telefone', '+55 85 98901-6850',
     'whatsapp', '5585989016850',
     'endereco', '', 'cnpj', '', 'email', '', 'logo', null,
     'cidade', 'Fortaleza - CE')),
  ('orcamento', jsonb_build_object(
     'validade_dias', 15,
     'condicoes_pagamento', 'PIX, cartão, transferência ou boleto.',
     'rodape', 'Orçamento sem valor fiscal. A nota fiscal é emitida após a aprovação, pelo sistema fiscal da empresa.')),
  ('whatsapp', jsonb_build_object(
     'numero_comercial', '5585989016850',
     'boas_vindas_ativa', true,
     'boas_vindas_texto', 'Olá! Obrigado por falar com a Polar Ar Condicionado. Em que podemos ajudar? Para falar com um atendente, escreva ATENDENTE. Para não receber mais mensagens, escreva SAIR.',
     'fora_horario_ativo', true,
     'fora_horario_texto', 'Recebemos a sua mensagem. O nosso horário de atendimento é de segunda a sexta, das 8h às 18h, e aos sábados das 8h às 12h. Responderemos assim que possível.',
     'horario', jsonb_build_object('dias_uteis', array[1,2,3,4,5], 'inicio', '08:00', 'fim', '18:00', 'sabado_fim', '12:00'),
     'palavras_humano', array['atendente', 'humano', 'pessoa'],
     'palavras_sair', array['sair', 'parar', 'cancelar', 'stop'],
     'template_lembrete', '', 'template_retorno_orcamento', '', 'template_confirmacao_visita', '', 'template_orcamento', '')),
  ('manutencao', jsonb_build_object('avisar_dias_antes', 7, 'hora_envio', '09:00'));

insert into public.orcamento_modelos (nome, tipo, descricao_servico, itens, condicoes_pagamento, prazo_execucao, validade_dias, observacoes) values
  ('Instalação de ar-condicionado', 'instalacao',
   'Instalação de aparelho de ar-condicionado split, com fixação das unidades interna e externa, interligação frigorífica e elétrica, teste de estanqueidade e partida.',
   '[{"tipo":"servico","descricao":"Instalação de split (até 12.000 BTUs)","quantidade":1,"valor_unitario":0},
     {"tipo":"material","descricao":"Tubulação de cobre com isolamento (metro)","quantidade":3,"valor_unitario":0},
     {"tipo":"material","descricao":"Suporte para condensadora","quantidade":1,"valor_unitario":0}]',
   'PIX, cartão ou transferência.', 'Até 2 dias úteis após a aprovação.', 15,
   'Infraestrutura elétrica dedicada é de responsabilidade do cliente, salvo se incluída neste orçamento.'),
  ('Manutenção preventiva', 'manutencao_preventiva',
   'Manutenção preventiva conforme plano de manutenção (PMOC quando aplicável): limpeza de filtros, verificação de pressão, corrente, drenos e componentes elétricos.',
   '[{"tipo":"servico","descricao":"Manutenção preventiva por equipamento","quantidade":1,"valor_unitario":0}]',
   'PIX, cartão ou transferência.', 'Agendamento em até 3 dias úteis.', 15, null),
  ('Manutenção corretiva', 'manutencao_corretiva',
   'Diagnóstico e correção de falha no equipamento, com substituição de peças quando necessário.',
   '[{"tipo":"servico","descricao":"Diagnóstico técnico","quantidade":1,"valor_unitario":0},
     {"tipo":"material","descricao":"Peça de reposição (especificar)","quantidade":1,"valor_unitario":0}]',
   'PIX, cartão ou transferência.', 'Conforme disponibilidade das peças.', 10, null),
  ('Higienização', 'higienizacao',
   'Higienização completa da unidade interna e externa, com produtos bactericidas, limpeza da serpentina, bandeja e dreno.',
   '[{"tipo":"servico","descricao":"Higienização de split","quantidade":1,"valor_unitario":0}]',
   'PIX, cartão ou transferência.', 'No dia agendado.', 15, null),
  ('Troca de equipamentos', 'troca_equipamento',
   'Remoção do equipamento antigo e instalação do novo equipamento, com reaproveitamento da infraestrutura quando possível.',
   '[{"tipo":"equipamento","descricao":"Equipamento novo (especificar modelo e BTUs)","quantidade":1,"valor_unitario":0},
     {"tipo":"servico","descricao":"Desinstalação do equipamento antigo","quantidade":1,"valor_unitario":0},
     {"tipo":"servico","descricao":"Instalação do equipamento novo","quantidade":1,"valor_unitario":0}]',
   'PIX, cartão, transferência ou boleto.', 'Até 5 dias úteis após a aprovação.', 10, null),
  ('Contrato de manutenção', 'manutencao_preventiva',
   'Contrato de manutenção preventiva periódica dos equipamentos de climatização, com visitas programadas e atendimento prioritário para chamados corretivos.',
   '[{"tipo":"servico","descricao":"Mensalidade do contrato (por equipamento)","quantidade":1,"valor_unitario":0}]',
   'Mensal, via boleto ou PIX.', 'Vigência de 12 meses.', 30, null),
  ('Visita técnica', 'visita_tecnica',
   'Visita técnica para avaliação do local, levantamento de carga térmica e indicação da solução de climatização.',
   '[{"tipo":"servico","descricao":"Visita técnica","quantidade":1,"valor_unitario":0}]',
   'PIX ou dinheiro.', 'No dia agendado.', 7, 'O valor da visita pode ser abatido no serviço, se aprovado.');

insert into public.respostas_rapidas (atalho, titulo, texto) values
  ('/ola', 'Saudação', 'Olá! Aqui é da Polar Ar Condicionado. Como podemos ajudar?'),
  ('/orcamento', 'Pedido de orçamento', 'Para prepararmos o orçamento, envie por favor: endereço, tipo e quantidade de aparelhos (BTUs) e o serviço desejado.'),
  ('/visita', 'Agendar visita', 'Podemos agendar uma visita técnica. Qual o melhor dia e horário para você?'),
  ('/pix', 'Pagamento por PIX', 'Aceitamos PIX, cartão, transferência e boleto. Enviamos os dados de pagamento após a aprovação do orçamento.'),
  ('/obrigado', 'Agradecimento', 'Obrigado pela confiança na Polar Ar Condicionado! Qualquer dúvida, estamos à disposição.');
