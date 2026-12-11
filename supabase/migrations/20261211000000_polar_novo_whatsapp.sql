-- Novo número comercial da Polar (WhatsApp): +55 85 98765-4091.
update public.configuracoes
   set valor = valor || jsonb_build_object('telefone', '+55 85 98765-4091', 'whatsapp', '5585987654091')
 where chave = 'empresa';
update public.configuracoes
   set valor = valor || jsonb_build_object('numero_comercial', '5585987654091')
 where chave = 'whatsapp';
