-- Англійські назви підприємств (nl_enterprises.name_en) за кодом підприємства.
-- Безпечно повторювати: заповнює ЛИШЕ порожні name_en, вручну введені значення не перезаписує.
-- Щоб примусово оновити всі — замініть умову нижче на `true`.
--
-- Підтверджено за відкритими джерелами: USPA (uspa.gov.ua/en), Ukrainian Danube Shipping Company (UDP),
-- State Hydrographic Service of Ukraine (IALA), Ukrainian Register of Shipping (ur.ua/en), назви в реєстрі
-- ЄДРПОУ (ДП «Адміністрація річкових портів», ДП ВШ «Укрводшлях», ДП «Морська пошуково-рятувальна служба»).
-- Назви портів і «Морріфсервіс» — переклад/транслітерація; звірте з установчими документами.
-- Абревіатури в дужках залишено лише офіційні (USPA, UDP, SHSU).

update public.nl_enterprises e
set name_en = v.name_en
from (
  values
    ('AMPU',      'SE “Ukrainian Sea Ports Authority” (USPA)'),
    ('ARP',       'SE “Administration of River Ports”'),
    ('ODESA',     'SE “Odesa Sea Commercial Port”'),
    ('PIVDENNYI', 'SE “Sea Commercial Port “Pivdennyi””'),
    ('CHORNO',    'SE “Sea Commercial Port “Chornomorsk””'),
    ('MYKOLAIV',  'SE “Mykolaiv Sea Commercial Port”'),
    ('IZMAIL',    'SE “Izmail Sea Commercial Port”'),
    ('RENI',      'SE “Reni Sea Commercial Port”'),
    ('UDP',       'PrJSC “Ukrainian Danube Shipping Company” (UDP)'),
    ('KILIA',     'Kilia Shipbuilding and Ship Repair Plant, structural subdivision of PrJSC “Ukrainian Danube Shipping Company”'),
    ('RSU',       'SE “Classification Society Ukrainian Register of Shipping”'),
    ('UVSH',      'SE of Waterways “Ukrvodshliakh”'),
    ('HYDRO',     'State Institution “State Hydrographic Service of Ukraine” (SHSU)'),
    ('MORREF',    'SE “Morrichservice”'),
    ('MSRS',      'SE “Maritime Search and Rescue Service”')
) as v(code, name_en)
where upper(e.code) = v.code
  and coalesce(btrim(e.name_en), '') = '';

-- Перевірка: підприємства, які й далі без англійської назви
select code, name
from public.nl_enterprises
where coalesce(btrim(name_en), '') = ''
order by name;