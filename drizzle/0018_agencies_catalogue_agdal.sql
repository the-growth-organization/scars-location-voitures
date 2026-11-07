-- Agences : on garde Témara, Rabat Agdal et l'Aéroport Rabat-Salé (créées si absentes) ; les autres sont fermées.
-- Une agence ne peut pas être supprimée (historique des réservations) : elle passe « inactive » et disparaît du site.
INSERT INTO agencies (slug, city, name, address, is_airport)
SELECT 'rabat-agdal', 'Rabat', 'Agence Agdal', 'Avenue de France, Agdal, Rabat', false
WHERE NOT EXISTS (SELECT 1 FROM agencies a WHERE a.slug = 'rabat-agdal' OR a.name ILIKE '%agdal%');
--> statement-breakpoint
INSERT INTO agencies (slug, city, name, address, is_airport)
SELECT 'temara', 'Témara', 'Agence Témara', 'Avenue Hassan II, Témara', false
WHERE NOT EXISTS (SELECT 1 FROM agencies a WHERE a.city ILIKE 't_mara' OR a.name ILIKE '%t_mara%') AND NOT EXISTS (SELECT 1 FROM agencies WHERE slug = 'temara');
--> statement-breakpoint
INSERT INTO agencies (slug, city, name, address, is_airport)
SELECT 'rabat-sale-aeroport', 'Rabat', 'Aéroport Rabat-Salé', 'Aéroport international de Rabat-Salé, Salé', true
WHERE NOT EXISTS (SELECT 1 FROM agencies a WHERE a.name ILIKE '%a_roport%' AND (a.city ILIKE 'rabat%' OR a.city ILIKE 'sal_%')) AND NOT EXISTS (SELECT 1 FROM agencies WHERE slug = 'rabat-sale-aeroport');
--> statement-breakpoint
UPDATE agencies a SET
  is_active = (a.slug = 'rabat-agdal' OR a.name ILIKE '%agdal%' OR a.city ILIKE 't_mara' OR a.name ILIKE '%t_mara%' OR (a.name ILIKE '%a_roport%' AND (a.city ILIKE 'rabat%' OR a.city ILIKE 'sal_%'))),
  deactivation_reason = CASE WHEN (a.slug = 'rabat-agdal' OR a.name ILIKE '%agdal%' OR a.city ILIKE 't_mara' OR a.name ILIKE '%t_mara%' OR (a.name ILIKE '%a_roport%' AND (a.city ILIKE 'rabat%' OR a.city ILIKE 'sal_%'))) THEN NULL ELSE 'Agence fermée : seules Témara, Rabat Agdal et l''Aéroport Rabat-Salé restent ouvertes.' END,
  updated_at = now();
--> statement-breakpoint
-- Voitures du catalogue 2025 dans l'agence Agdal (immatriculations provisoires AGD-CAT-xx, à corriger dans la fiche).
INSERT INTO cars (agency_id, plate_number, brand, model, year, category, transmission, fuel, seats, doors, luggage, color_name, color_hex, daily_price, deposit, mileage, air_conditioning)
SELECT (SELECT a.id FROM agencies a WHERE a.slug = 'rabat-agdal' OR a.name ILIKE '%agdal%' ORDER BY (a.slug = 'rabat-agdal') DESC, a.id LIMIT 1), v.plate, v.brand, v.model, v.year, v.category, 'automatic'::transmission, v.fuel, v.seats, v.doors, v.luggage, v.color, v.hex, v.price, v.deposit, v.km, true
FROM (VALUES
  ('AGD-CAT-01', 'Range Rover', 'Vogue', 2025, 'suv_4x4'::car_category, 'diesel'::fuel, 5, 5, 4, 'Or champagne', '#b9a58c', 4900, 30000, 8000),
  ('AGD-CAT-02', 'Range Rover', 'Sport', 2025, 'suv_4x4'::car_category, 'diesel'::fuel, 5, 5, 4, 'Gris bleu', '#4c5566', 3000, 25000, 9000),
  ('AGD-CAT-03', 'Range Rover', 'Evoque', 2025, 'suv_4x4'::car_category, 'diesel'::fuel, 5, 5, 3, 'Blanc', '#f1f1f1', 1190, 15000, 7000),
  ('AGD-CAT-04', 'Range Rover', 'Evoque Velar', 2024, 'suv_4x4'::car_category, 'diesel'::fuel, 5, 5, 3, 'Blanc', '#eeeeee', 990, 15000, 18000),
  ('AGD-CAT-05', 'Porsche', 'Macan', 2025, 'suv_4x4'::car_category, 'petrol'::fuel, 5, 5, 3, 'Noir', '#151515', 2000, 25000, 6000),
  ('AGD-CAT-06', 'Porsche', 'Cayenne Coupé', 2025, 'suv_4x4'::car_category, 'petrol'::fuel, 5, 5, 3, 'Gris quartz', '#5a5d63', 3000, 30000, 6000),
  ('AGD-CAT-07', 'Audi', 'Q8 S line', 2025, 'suv_4x4'::car_category, 'diesel'::fuel, 5, 5, 4, 'Gris Daytona', '#3a3c40', 2000, 25000, 7000),
  ('AGD-CAT-08', 'Audi', 'A6 Full option', 2025, 'sedan'::car_category, 'diesel'::fuel, 5, 4, 3, 'Gris', '#8a8a8e', 1190, 15000, 7000),
  ('AGD-CAT-09', 'Audi', 'A6', 2023, 'sedan'::car_category, 'diesel'::fuel, 5, 4, 3, 'Gris bleu', '#4a5160', 990, 12000, 28000),
  ('AGD-CAT-10', 'Audi', 'Q3', 2025, 'crossover'::car_category, 'diesel'::fuel, 5, 5, 3, 'Vert kaki', '#6b6b5a', 990, 12000, 6000),
  ('AGD-CAT-11', 'Mercedes-Benz', 'CLA 220d Pack AMG', 2024, 'sedan'::car_category, 'diesel'::fuel, 5, 4, 2, 'Gris graphite', '#34363b', 1190, 15000, 15000),
  ('AGD-CAT-12', 'Mercedes-Benz', 'Vito', 2025, 'van'::car_category, 'diesel'::fuel, 8, 5, 6, 'Noir', '#141414', 1200, 15000, 9000),
  ('AGD-CAT-13', 'Volkswagen', 'Touareg', 2023, 'suv_4x4'::car_category, 'diesel'::fuel, 5, 5, 4, 'Gris', '#5b5e63', 990, 12000, 30000),
  ('AGD-CAT-14', 'Volkswagen', 'Touareg', 2025, 'suv_4x4'::car_category, 'diesel'::fuel, 5, 5, 4, 'Gris', '#5b5e63', 1190, 15000, 6000),
  ('AGD-CAT-15', 'Volkswagen', 'T-Roc Full option', 2024, 'crossover'::car_category, 'petrol'::fuel, 5, 5, 2, 'Bleu pétrole', '#5e7787', 690, 8000, 14000),
  ('AGD-CAT-16', 'Renault', 'Arkana Hybride', 2024, 'crossover'::car_category, 'hybrid'::fuel, 5, 5, 3, 'Blanc', '#f2f2f2', 590, 6000, 16000),
  ('AGD-CAT-17', 'Kia', 'Sportage', 2024, 'suv_4x4'::car_category, 'diesel'::fuel, 5, 5, 3, 'Blanc', '#f2f2f2', 590, 6000, 15000),
  ('AGD-CAT-18', 'Hyundai', 'Tucson', 2023, 'suv_4x4'::car_category, 'diesel'::fuel, 5, 5, 3, 'Gris foncé', '#3d4147', 490, 5000, 32000),
  ('AGD-CAT-19', 'Hyundai', 'Sonata Hybrid Full option', 2023, 'sedan'::car_category, 'hybrid'::fuel, 5, 4, 3, 'Gris bleu', '#3b4452', 590, 6000, 30000),
  ('AGD-CAT-20', 'Jeep', 'Renegade', 2023, 'crossover'::car_category, 'diesel'::fuel, 5, 5, 2, 'Gris', '#4f5560', 490, 5000, 29000),
  ('AGD-CAT-21', 'Hyundai', 'Accent', 2022, 'sedan'::car_category, 'petrol'::fuel, 5, 4, 2, 'Blanc', '#f2f2f2', 330, 4000, 45000),
  ('AGD-CAT-22', 'Dacia', 'Duster', 2023, 'suv_4x4'::car_category, 'diesel'::fuel, 5, 5, 3, 'Gris', '#6d7177', 350, 4000, 35000),
  ('AGD-CAT-23', 'Renault', 'Clio 5', 2024, 'city_car'::car_category, 'petrol'::fuel, 5, 5, 2, 'Gris', '#6b6e74', 330, 4000, 15000),
  ('AGD-CAT-24', 'Renault', 'Clio 4', 2019, 'city_car'::car_category, 'diesel'::fuel, 5, 5, 2, 'Bleu', '#3d4e66', 300, 3000, 70000),
  ('AGD-CAT-25', 'Dacia', 'Logan', 2023, 'sedan'::car_category, 'diesel'::fuel, 5, 4, 2, 'Gris clair', '#b8bcc2', 300, 3000, 38000)
) AS v(plate, brand, model, year, category, fuel, seats, doors, luggage, color, hex, price, deposit, km)
ON CONFLICT (plate_number) DO NOTHING;
--> statement-breakpoint
-- Photo principale de chaque voiture (tirée du catalogue, servie par le site : /cars/catalogue/…).
INSERT INTO car_images (car_id, public_id, url, position, view)
SELECT c.id, 'static:cars/catalogue/' || v.img || '.jpg', '/cars/catalogue/' || v.img || '.jpg', 0, 'main'
FROM cars c JOIN (VALUES
  ('AGD-CAT-01', 'range-rover-vogue'),
  ('AGD-CAT-02', 'range-rover-sport'),
  ('AGD-CAT-03', 'range-rover-evoque-2025'),
  ('AGD-CAT-04', 'range-rover-evoque-2024'),
  ('AGD-CAT-05', 'porsche-macan'),
  ('AGD-CAT-06', 'porsche-cayenne-coupe'),
  ('AGD-CAT-07', 'audi-q8'),
  ('AGD-CAT-08', 'audi-a6-2025'),
  ('AGD-CAT-09', 'audi-a6-2023'),
  ('AGD-CAT-10', 'audi-q3'),
  ('AGD-CAT-11', 'mercedes-cla-220d'),
  ('AGD-CAT-12', 'mercedes-vito'),
  ('AGD-CAT-13', 'vw-touareg'),
  ('AGD-CAT-14', 'vw-touareg'),
  ('AGD-CAT-15', 'vw-t-roc'),
  ('AGD-CAT-16', 'renault-arkana'),
  ('AGD-CAT-17', 'kia-sportage'),
  ('AGD-CAT-18', 'hyundai-tucson'),
  ('AGD-CAT-19', 'hyundai-sonata'),
  ('AGD-CAT-20', 'jeep-renegade'),
  ('AGD-CAT-21', 'hyundai-accent'),
  ('AGD-CAT-22', 'dacia-duster'),
  ('AGD-CAT-23', 'renault-clio-5'),
  ('AGD-CAT-24', 'renault-clio-4'),
  ('AGD-CAT-25', 'dacia-logan')
) AS v(plate, img) ON v.plate = c.plate_number
WHERE NOT EXISTS (SELECT 1 FROM car_images i WHERE i.car_id = c.id);
--> statement-breakpoint
INSERT INTO car_translations (car_id, locale, description)
SELECT c.id, 'fr'::locale, v.d FROM cars c JOIN (VALUES
  ('AGD-CAT-01', 'Range Rover Vogue 2025, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-02', 'Range Rover Sport 2025, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-03', 'Range Rover Evoque 2025, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-04', 'Range Rover Evoque Velar 2024, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-05', 'Porsche Macan 2025, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-06', 'Porsche Cayenne Coupé 2025, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-07', 'Audi Q8 S line 2025, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-08', 'Audi A6 Full option 2025, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-09', 'Audi A6 2023, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-10', 'Audi Q3 2025, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-11', 'Mercedes-Benz CLA 220d Pack AMG 2024, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-12', 'Mercedes-Benz Vito 2025, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-13', 'Volkswagen Touareg 2023, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-14', 'Volkswagen Touareg 2025, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-15', 'Volkswagen T-Roc Full option 2024, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-16', 'Renault Arkana Hybride 2024, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-17', 'Kia Sportage 2024, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-18', 'Hyundai Tucson 2023, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-19', 'Hyundai Sonata Hybrid Full option 2023, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-20', 'Jeep Renegade 2023, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-21', 'Hyundai Accent 2022, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-22', 'Dacia Duster 2023, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-23', 'Renault Clio 5 2024, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-24', 'Renault Clio 4 2019, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.'),
  ('AGD-CAT-25', 'Dacia Logan 2023, en location à l''agence Rabat Agdal. Boîte automatique, climatisation. Le prix peut varier selon la saison et la durée de location.')
) AS v(plate, d) ON v.plate = c.plate_number
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO car_translations (car_id, locale, description)
SELECT c.id, 'en'::locale, v.d FROM cars c JOIN (VALUES
  ('AGD-CAT-01', 'Range Rover Vogue 2025, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-02', 'Range Rover Sport 2025, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-03', 'Range Rover Evoque 2025, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-04', 'Range Rover Evoque Velar 2024, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-05', 'Porsche Macan 2025, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-06', 'Porsche Cayenne Coupé 2025, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-07', 'Audi Q8 S line 2025, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-08', 'Audi A6 Full option 2025, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-09', 'Audi A6 2023, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-10', 'Audi Q3 2025, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-11', 'Mercedes-Benz CLA 220d Pack AMG 2024, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-12', 'Mercedes-Benz Vito 2025, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-13', 'Volkswagen Touareg 2023, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-14', 'Volkswagen Touareg 2025, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-15', 'Volkswagen T-Roc Full option 2024, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-16', 'Renault Arkana Hybride 2024, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-17', 'Kia Sportage 2024, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-18', 'Hyundai Tucson 2023, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-19', 'Hyundai Sonata Hybrid Full option 2023, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-20', 'Jeep Renegade 2023, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-21', 'Hyundai Accent 2022, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-22', 'Dacia Duster 2023, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-23', 'Renault Clio 5 2024, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-24', 'Renault Clio 4 2019, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.'),
  ('AGD-CAT-25', 'Dacia Logan 2023, available at our Rabat Agdal agency. Automatic gearbox, air conditioning. The price may vary with the season and rental length.')
) AS v(plate, d) ON v.plate = c.plate_number
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO car_translations (car_id, locale, description)
SELECT c.id, 'ar'::locale, v.d FROM cars c JOIN (VALUES
  ('AGD-CAT-01', 'Range Rover Vogue 2025 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-02', 'Range Rover Sport 2025 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-03', 'Range Rover Evoque 2025 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-04', 'Range Rover Evoque Velar 2024 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-05', 'Porsche Macan 2025 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-06', 'Porsche Cayenne Coupé 2025 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-07', 'Audi Q8 S line 2025 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-08', 'Audi A6 Full option 2025 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-09', 'Audi A6 2023 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-10', 'Audi Q3 2025 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-11', 'Mercedes-Benz CLA 220d Pack AMG 2024 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-12', 'Mercedes-Benz Vito 2025 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-13', 'Volkswagen Touareg 2023 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-14', 'Volkswagen Touareg 2025 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-15', 'Volkswagen T-Roc Full option 2024 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-16', 'Renault Arkana Hybride 2024 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-17', 'Kia Sportage 2024 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-18', 'Hyundai Tucson 2023 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-19', 'Hyundai Sonata Hybrid Full option 2023 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-20', 'Jeep Renegade 2023 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-21', 'Hyundai Accent 2022 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-22', 'Dacia Duster 2023 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-23', 'Renault Clio 5 2024 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-24', 'Renault Clio 4 2019 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.'),
  ('AGD-CAT-25', 'Dacia Logan 2023 متوفرة للكراء في وكالة الرباط أكدال. ناقل حركة أوتوماتيكي ومكيف هواء. قد يختلف السعر حسب الموسم ومدة الكراء.')
) AS v(plate, d) ON v.plate = c.plate_number
ON CONFLICT DO NOTHING;
