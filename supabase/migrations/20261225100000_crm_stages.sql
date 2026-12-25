-- «Обзвон»: стадии сделки вокруг руководства магазина (ЛПР) и его номер.
-- Только расширяет список допустимых значений: сохранённые статусы, звонки и заметки не меняются.

alter table public.crm_shops add column contact_phone text;
comment on column public.crm_shops.contact_phone is 'Номер руководства (ЛПР); имя и должность в contact_person';

alter table public.crm_shops drop constraint crm_shops_status_check;
alter table public.crm_shops add constraint crm_shops_status_check check (status in (
  'new', 'messaged', 'no_answer', 'callback', 'passed_up', 'lpr_contact', 'lpr_sent', 'lpr_replied',
  'visit_needed', 'visit_planned', 'registered', 'refused'));

alter table public.crm_calls drop constraint crm_calls_outcome_check;
alter table public.crm_calls add constraint crm_calls_outcome_check check (outcome in (
  'messaged', 'no_answer', 'callback', 'passed_up', 'lpr_contact', 'lpr_sent', 'lpr_replied',
  'visit_needed', 'visit_planned', 'registered', 'refused', 'note'));
