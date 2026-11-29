-- ============================================================================
-- NuvemPark — 59: Prova da db/58 (links de acesso do operador)
-- Rodar no SQL Editor DEPOIS da 58. Não deixa nenhum dado: tudo roda numa
-- subtransação que é desfeita no fim, com ou sem `begin … rollback` em volta.
--
-- COMO LER O RESULTADO
--   ✅ a última linha mostra "✅ Links de acesso OK (db/58)";
--   ❌ qualquer falha para o script com "FALHOU: <o quê>". Nada fica gravado.
--
-- Dados de teste: rede, pátio e operador com o sufixo aleatório v_tag.
--
-- Ensaio antes de aplicar de verdade:
--   begin;  <db/58>  <db/59>  rollback;
-- ============================================================================

do $$
declare
  v_tag   text := substr(md5(random()::text || clock_timestamp()::text), 1, 10);
  v_hash  text := encode(sha256(convert_to('token-59-' || v_tag, 'UTF8')), 'hex');
  v_hash2 text := encode(sha256(convert_to('token-59b-' || v_tag, 'UTF8')), 'hex');
  v_ok    boolean;
  v_n     int;
  v_t     uuid;
  v_p     uuid;
  v_o     uuid;
  v_link  uuid;
  v_depois timestamptz;
  v_role  text;
begin
  begin  -- subtransação: desfeita no fim pela sentinela '__links_ok__'

    insert into public.tenants (nome, codigo) values ('Teste 59 ' || v_tag, 'L59' || v_tag)
    returning id into v_t;
    insert into public.patios (tenant_id, nome) values (v_t, 'Pátio 59')
    returning id into v_p;
    insert into public.operadores (tenant_id, nome, usuario, senha_hash)
    values (v_t, 'Operador 59', 'OP59' || upper(v_tag), 'x')
    returning id into v_o;

    ---------------------------------------------------------------------------
    -- 1) Gravação válida
    ---------------------------------------------------------------------------
    insert into public.operador_links_acesso
      (tenant_id, operador_id, patio_id, token_hash, origem, expira_em)
    values (v_t, v_o, v_p, v_hash, 'operadores', now() + interval '24 hours')
    returning id into v_link;

    ---------------------------------------------------------------------------
    -- 2) O mesmo hash não entra duas vezes
    ---------------------------------------------------------------------------
    v_ok := true;
    begin
      insert into public.operador_links_acesso
        (tenant_id, operador_id, patio_id, token_hash, origem, expira_em)
      values (v_t, v_o, v_p, v_hash, 'operadores', now() + interval '24 hours');
    exception when unique_violation then v_ok := false;
    end;
    if v_ok then raise exception 'FALHOU: token_hash repetido entrou'; end if;

    ---------------------------------------------------------------------------
    -- 3) Token cru (não-hash) é barrado
    ---------------------------------------------------------------------------
    v_ok := true;
    begin
      insert into public.operador_links_acesso
        (tenant_id, operador_id, patio_id, token_hash, origem, expira_em)
      values (v_t, v_o, v_p, 'q3J0tokenCruBase64url', 'operadores', now() + interval '1 hour');
    exception when check_violation then v_ok := false;
    end;
    if v_ok then raise exception 'FALHOU: token cru entrou no lugar do hash'; end if;

    ---------------------------------------------------------------------------
    -- 4) Origem fora da lista e validade no passado são barradas
    ---------------------------------------------------------------------------
    v_ok := true;
    begin
      insert into public.operador_links_acesso
        (tenant_id, operador_id, patio_id, token_hash, origem, expira_em)
      values (v_t, v_o, v_p, v_hash2, 'site', now() + interval '1 hour');
    exception when check_violation then v_ok := false;
    end;
    if v_ok then raise exception 'FALHOU: origem inválida entrou'; end if;

    v_ok := true;
    begin
      insert into public.operador_links_acesso
        (tenant_id, operador_id, patio_id, token_hash, origem, expira_em)
      values (v_t, v_o, v_p, v_hash2, 'onboarding', now() - interval '1 minute');
    exception when check_violation then v_ok := false;
    end;
    if v_ok then raise exception 'FALHOU: link já vencido na criação entrou'; end if;

    ---------------------------------------------------------------------------
    -- 5) anon e authenticated não leem nem escrevem
    ---------------------------------------------------------------------------
    foreach v_role in array array['anon', 'authenticated'] loop
      v_ok := true;
      begin
        perform set_config('role', v_role, true);
        perform 1 from public.operador_links_acesso limit 1;
      exception when insufficient_privilege then v_ok := false;
      end;
      perform set_config('role', 'postgres', true);
      if v_ok then raise exception 'FALHOU: % leu operador_links_acesso', v_role; end if;

      v_ok := true;
      begin
        perform set_config('role', v_role, true);
        insert into public.operador_links_acesso
          (tenant_id, operador_id, patio_id, token_hash, origem, expira_em)
        values (v_t, v_o, v_p, v_hash2, 'operadores', now() + interval '1 hour');
      exception when insufficient_privilege then v_ok := false;
      end;
      perform set_config('role', 'postgres', true);
      if v_ok then raise exception 'FALHOU: % gravou em operador_links_acesso', v_role; end if;
    end loop;

    ---------------------------------------------------------------------------
    -- 6) Amarração e gasto atômicos: só a 1ª chamada pega a linha
    ---------------------------------------------------------------------------
    update public.operador_links_acesso set device_uuid = 'aparelho-A'
     where id = v_link and device_uuid is null;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'FALHOU: amarração ao 1º aparelho não pegou'; end if;

    update public.operador_links_acesso set device_uuid = 'aparelho-B'
     where id = v_link and device_uuid is null;
    get diagnostics v_n = row_count;
    if v_n <> 0 then raise exception 'FALHOU: 2º aparelho roubou a amarração'; end if;

    update public.operador_links_acesso set usado_em = now()
     where id = v_link and usado_em is null and revogado_em is null and expira_em > now();
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'FALHOU: gasto do link não pegou'; end if;

    update public.operador_links_acesso set usado_em = now()
     where id = v_link and usado_em is null and revogado_em is null and expira_em > now();
    get diagnostics v_n = row_count;
    if v_n <> 0 then raise exception 'FALHOU: link gasto duas vezes'; end if;

    ---------------------------------------------------------------------------
    -- 7) Trigger de atualizado_em
    ---------------------------------------------------------------------------
    -- Dentro de uma transação now() não anda, então só dá para provar que o
    -- trigger existe e que a coluna segue preenchida depois dos updates.
    select atualizado_em into v_depois from public.operador_links_acesso where id = v_link;
    if v_depois is null then raise exception 'FALHOU: atualizado_em ficou nulo'; end if;
    select count(*) into v_n from pg_trigger
     where tgrelid = 'public.operador_links_acesso'::regclass
       and tgname = 'trg_operador_links_acesso_updated';
    if v_n <> 1 then raise exception 'FALHOU: trigger de atualizado_em não existe'; end if;

    ---------------------------------------------------------------------------
    -- 8) Índice dos ativos existe e RLS está forçada
    ---------------------------------------------------------------------------
    select count(*) into v_n from pg_indexes
     where schemaname = 'public' and indexname = 'idx_operador_links_acesso_ativos';
    if v_n <> 1 then raise exception 'FALHOU: índice dos links ativos não existe'; end if;

    select count(*) into v_n from pg_class
     where oid = 'public.operador_links_acesso'::regclass
       and relrowsecurity and relforcerowsecurity;
    if v_n <> 1 then raise exception 'FALHOU: RLS não está ligada e forçada'; end if;

    if not has_table_privilege('service_role', 'public.operador_links_acesso',
                               'select, insert, update') then
      raise exception 'FALHOU: service_role sem acesso a operador_links_acesso';
    end if;

    ---------------------------------------------------------------------------
    -- 9) Apagar o operador leva os links junto (cascade)
    ---------------------------------------------------------------------------
    delete from public.operadores where id = v_o;
    select count(*) into v_n from public.operador_links_acesso where operador_id = v_o;
    if v_n <> 0 then raise exception 'FALHOU: link ficou órfão depois de apagar o operador'; end if;

    raise exception '__links_ok__';
  exception when raise_exception then
    if sqlerrm <> '__links_ok__' then
      raise;
    end if;
  end;
end $$;

select '✅ Links de acesso OK (db/58)' as resultado;
