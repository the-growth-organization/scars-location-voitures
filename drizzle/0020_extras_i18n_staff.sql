ALTER TABLE "extras" ADD COLUMN "names" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "extras" ADD COLUMN "staff_only" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE extras SET names = '{"en": "Child seat", "es": "Silla infantil", "de": "Kindersitz", "ar": "مقعد الأطفال", "ary": "كرسي ديال الدراري", "ja": "チャイルドシート", "zh": "儿童座椅", "ko": "어린이 카시트"}'::jsonb WHERE code = 'child_seat' AND names = '{}'::jsonb;
--> statement-breakpoint
UPDATE extras SET names = '{"en": "GPS navigator", "es": "Navegador GPS", "de": "GPS-Navigationsgerät", "ar": "جهاز الملاحة GPS", "ary": "GPS", "ja": "GPSナビ", "zh": "GPS 导航仪", "ko": "GPS 내비게이션"}'::jsonb WHERE code = 'gps' AND names = '{}'::jsonb;
--> statement-breakpoint
UPDATE extras SET names = '{"en": "Mobile Wi-Fi", "es": "Wi-Fi móvil", "de": "Mobiles WLAN", "ar": "واي فاي متنقل", "ary": "ويفي متنقل", "ja": "モバイルWi-Fi", "zh": "移动 Wi-Fi", "ko": "휴대용 와이파이"}'::jsonb WHERE code = 'wifi' AND names = '{}'::jsonb;
--> statement-breakpoint
UPDATE extras SET names = '{"en": "Full insurance, no excess", "es": "Seguro a todo riesgo sin franquicia", "de": "Vollkasko ohne Selbstbeteiligung", "ar": "تأمين شامل بدون تحمّل", "ary": "تأمين شامل بلا فرانشيز", "ja": "免責なしフル保険", "zh": "全险（无免赔额）", "ko": "자기부담금 없는 종합보험"}'::jsonb WHERE code = 'full_insurance' AND names = '{}'::jsonb;
--> statement-breakpoint
UPDATE extras SET names = '{"en": "Do you need a driver?", "es": "¿Necesita un chófer?", "de": "Brauchen Sie einen Fahrer?", "ar": "هل تحتاج إلى سائق؟", "ary": "محتاج شيفور؟", "ja": "運転手が必要ですか？", "zh": "需要司机吗？", "ko": "기사가 필요하신가요?"}'::jsonb WHERE code = 'extra_driver' AND names = '{}'::jsonb;
--> statement-breakpoint
UPDATE extras SET names = '{"en": "Baby seat (9-36 kg)", "es": "Silla de bebé (9-36 kg)", "de": "Babysitz (9-36 kg)", "ar": "مقعد الرضيع (9-36 كغ)", "ary": "كرسي البيبي (9-36 كيلو)", "ja": "ベビーシート（9〜36kg）", "zh": "婴儿座椅（9-36 公斤）", "ko": "유아용 카시트 (9-36kg)"}'::jsonb WHERE code = 'baby_seat' AND names = '{}'::jsonb;
--> statement-breakpoint
UPDATE extras SET names = '{"en": "Roadside assistance (Maroc Assistance)", "es": "Asistencia (Maroc Assistance)", "de": "Pannenhilfe (Maroc Assistance)", "ar": "المساعدة (Maroc Assistance)", "ary": "المساعدة (Maroc Assistance)", "ja": "ロードサービス（Maroc Assistance）", "zh": "道路救援（Maroc Assistance）", "ko": "긴급출동 (Maroc Assistance)"}'::jsonb WHERE code = 'assistance' AND names = '{}'::jsonb;
--> statement-breakpoint
INSERT INTO extras (code, name, price_per_day, pricing, sort_order, is_active, staff_only, names) VALUES ('delivery', 'Déplacement de la voiture jusqu''au client', 0, 'once', 90, true, true, '{"en": "Car delivered to the customer", "es": "Entrega del coche al cliente", "de": "Lieferung des Autos zum Kunden", "ar": "توصيل السيارة إلى العميل", "ary": "توصيل الطوموبيل للكليان", "ja": "お客様への車両配送", "zh": "送车上门", "ko": "고객에게 차량 배송"}'::jsonb) ON CONFLICT (code) DO NOTHING;
--> statement-breakpoint
INSERT INTO extras (code, name, price_per_day, pricing, sort_order, is_active, staff_only, names) VALUES ('collection', 'Récupération de la voiture chez le client', 0, 'once', 91, true, true, '{"en": "Car collected from the customer", "es": "Recogida del coche en casa del cliente", "de": "Abholung des Autos beim Kunden", "ar": "استرجاع السيارة من عند العميل", "ary": "جيبان الطوموبيل من عند الكليان", "ja": "お客様宅からの車両引取り", "zh": "上门取车", "ko": "고객에게서 차량 회수"}'::jsonb) ON CONFLICT (code) DO NOTHING;
