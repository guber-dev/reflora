-- Reference data and initial business settings (owner decisions of 2026-11-30).

insert into public.cities (id, name_ru) values ('bishkek', 'Бишкек') on conflict do nothing;

insert into public.districts (city_id, name_ru, sort) values
  ('bishkek', 'Первомайский р-н', 1),
  ('bishkek', 'Свердловский р-н', 2),
  ('bishkek', 'Ленинский р-н', 3),
  ('bishkek', 'Октябрьский р-н', 4),
  ('bishkek', 'Пригород', 5)
on conflict do nothing;

insert into public.taxonomy (kind, slug, name_ru, sort) values
  ('flower', 'roses', 'Розы', 1),
  ('flower', 'peonies', 'Пионы', 2),
  ('flower', 'tulips', 'Тюльпаны', 3),
  ('flower', 'chrysanthemums', 'Хризантемы', 4),
  ('flower', 'hydrangeas', 'Гортензии', 5),
  ('flower', 'lilies', 'Лилии', 6),
  ('flower', 'eustomas', 'Эустомы', 7),
  ('flower', 'sunflowers', 'Подсолнухи', 8),
  ('flower', 'gerberas', 'Герберы', 9),
  ('flower', 'orchids', 'Орхидеи', 10),
  ('flower', 'peony_roses', 'Пионовидные розы', 11),
  ('flower', 'mix', 'Сборные', 12),
  ('color', 'white', 'Белый', 1),
  ('color', 'pink', 'Розовый', 2),
  ('color', 'red', 'Красный', 3),
  ('color', 'peach', 'Персиковый', 4),
  ('color', 'yellow', 'Жёлтый', 5),
  ('color', 'purple', 'Сиреневый', 6),
  ('color', 'blue', 'Голубой', 7),
  ('color', 'mixed', 'Разноцветный', 8),
  ('style', 'gentle', 'Нежный', 1),
  ('style', 'bright', 'Яркий', 2),
  ('style', 'classic', 'Классика', 3),
  ('style', 'minimal', 'Минимализм', 4),
  ('style', 'luxury', 'Роскошный', 5),
  ('style', 'wild', 'Полевой', 6),
  ('format', 'bouquet', 'Букет', 1),
  ('format', 'mono', 'Монобукет', 2),
  ('format', 'box', 'Коробка', 3),
  ('format', 'basket', 'Корзина', 4),
  ('format', 'composition', 'Композиция', 5)
on conflict do nothing;

insert into public.settings (key, value, comment) values
  ('commission.default', '0', 'Комиссия по умолчанию, %'),
  ('commission.shop', '0', 'Комиссия для магазинов, %'),
  ('commission.private', '0', 'Комиссия для частных продавцов, %'),
  ('referral.percent', '5', 'Баллы за покупку приглашённого, % от цены букета'),
  ('referral.binding_days', 'null', 'Срок привязки реферала; null = бессрочно'),
  ('referral.pending_hours', '24', 'Через сколько часов баллы становятся доступными'),
  ('referral.max_points_per_order', 'null', 'Лимит баллов за заказ; null = без лимита'),
  ('mechanics.referrals_enabled', 'true', 'Реферальная программа включена'),
  ('mechanics.tasks_enabled', 'true', 'Задания включены'),
  ('payment.mode', '"platform"', 'platform = оплата на счёт Reflora, direct = напрямую продавцу'),
  ('order.reserve_minutes', '30', 'Сколько минут букет держится за неоплаченным заказом'),
  ('reco.weights', '{"preferences":0.35,"freshness":0.20,"novelty":0.15,"distance":0.10,"quality":0.10,"diversity":0.10}', 'Веса формулы рекомендаций');
