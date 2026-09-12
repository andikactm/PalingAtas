insert into public.categories(name,slug,icon,description,display_order) values
('AI & Technology','ai-technology','spark','Teknologi dan kecerdasan buatan.',1),
('Software & SaaS','software-saas','code','Software untuk keseharian dan bisnis.',2),
('E-Commerce & Retail','ecommerce-retail','bag','Toko daring dan retail.',3),
('Food & Beverage','food-beverage','cup','Makanan, minuman, dan cerita rasa.',4),
('Fashion','fashion','shirt','Gaya dan pakaian.',5),
('Finance & Fintech','finance-fintech','wallet','Layanan keuangan dan fintech.',6),
('Gaming','gaming','game','Game dan pengalaman bermain.',7),
('Media & Entertainment','media-entertainment','play','Media dan hiburan.',8),
('Education','education','book','Belajar dan pendidikan.',9),
('Automotive','automotive','car','Otomotif dan mobilitas.',10),
('Beauty & Lifestyle','beauty-lifestyle','flower','Kecantikan dan gaya hidup.',11),
('Services & Agency','services-agency','briefcase','Jasa profesional dan agensi.',12),
('Property','property','home','Properti dan hunian.',13),
('Travel & Hospitality','travel-hospitality','compass','Perjalanan dan hospitality.',14),
('Other','other','mountain','Setiap brand punya tempat mendaki.',15)
on conflict(slug) do nothing;
