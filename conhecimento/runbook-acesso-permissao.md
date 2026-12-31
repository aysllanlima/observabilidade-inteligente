# Runbook — Acesso e permissões (demonstração)

Serviço: contas e acessos internos. Categoria: acesso_e_permissao.

## Sintomas
Colaborador não consegue acessar o painel; bot responde "sem permissão";
integração falha após troca de senha de uma conta de serviço.

## Causas conhecidas
1. Usuário fora do grupo autorizado (ex.: lista de usuários do bot).
2. Senha/token de conta de serviço rotacionado sem atualizar as credenciais.
3. Permissão revogada por política de segurança após período sem uso.

## Procedimento
1. Confirmar a identidade de quem pede antes de qualquer liberação.
2. Verificar grupo/perfil do usuário no sistema de origem.
3. Para conta de serviço, atualizar a credencial no cofre do n8n e testar com
   uma execução manual controlada.

## Ação relevante (exige validação humana)
Conceder acesso administrativo ou liberar usuário externo — sempre com aprovação
de um responsável, nunca só pela recomendação automática.
