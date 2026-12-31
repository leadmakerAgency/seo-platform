-- 0133_weekly_catalog: marks today's catalog rows One-time, Weekly or both, and adds researched weekly
-- sites (docs/plans/backlinks/13-one-time-and-weekly-links.md, Phase 5 C). Every site in part 2 was
-- opened on 2026-12-31 and its rules page read; costs and link marks stay "typical" until someone on the
-- team checks a row (verified_at stays empty). Part 3 are the weak sites of plan section 2.3: switched
-- off, so they're never offered, and their warning shows when someone adds one by hand.
-- Everything not named here keeps the default: one_time.

-- 1. Rows we already had.
update public.backlink_catalog c set cadence = v.cadence, post_types = v.types::public.backlink_post_type[],
  rules_note = coalesce(c.rules_note, v.rules_note), warnings = coalesce(v.warnings, c.warnings)
from (values
  ('medium.com', 'both', array['blog_sharing']::text[], 'Share the client''s own articles or write new ones under the business name. Use Import so the original keeps the credit.', 'Links are nofollow. Posts in a publication about the client''s subject do better than a lonely profile.'::text),
  ('substack.com', 'both', array['blog_sharing']::text[], 'A newsletter by the business. Real content each time; no copied articles.', null),
  ('linkedin.com/pulse', 'both', array['blog_sharing']::text[], 'An article by a named person or the Company Page, once a week at most.', null),
  ('wordpress.com', 'both', array['blog_sharing']::text[], 'A free blog of the business. Only with real new content.', 'Low value: a blog nobody reads helps little.'),
  ('blogger.com', 'both', array['blog_sharing']::text[], 'A free blog of the business. Only with real new content.', null),
  ('tumblr.com', 'both', array['blog_sharing', 'image_sharing']::text[], 'Short posts and pictures about the client''s subject, with tags.', 'Low value unless the client''s subject has readers there.'),
  ('hashnode.com', 'both', array['blog_sharing']::text[], 'Technical articles for programmers. Set the original address as canonical.', null),
  ('dev.to', 'both', array['blog_sharing']::text[], 'Technical articles for programmers, with little self-promotion.', 'For programmers only. Links are marked as user content.'),
  ('pinterest.com', 'both', array['image_sharing']::text[], 'Fresh pictures on a board about the client''s subject, each linking to a matching page.', 'Most links are nofollow. It sends visitors for beauty, home, food and fashion; little for others.'),
  ('reddit.com', 'weekly', array['community_post', 'qa_submission']::text[], 'Every subreddit has its own rules: read them first. Answer questions, say who you are, and link only where the rules allow it.', null),
  ('quora.com', 'weekly', array['qa_submission']::text[], 'Answer real questions about the client''s subject and say who you are. One link where it truly helps.', 'Pages checked were marked "don''t index" and no link showed when signed out. Use it for readers, not for ranking.'),
  ('indiehackers.com', 'both', array['community_post']::text[], 'Share real lessons from building the business. Plain adverts are removed.', 'For founders and software makers.'),
  ('helpareporter.com', 'both', array['qa_submission']::text[], 'Answer the journalist requests that fit the client''s subject. The link appears on the publication that uses the answer: paste that address as the live link.', null),
  ('featured.com', 'both', array['qa_submission']::text[], 'Answer the journalist requests that fit the client''s subject. The link appears on the publication that uses the answer: paste that address as the live link.', null),
  ('qwoted.com', 'both', array['qa_submission']::text[], 'Answer the journalist requests that fit the client''s subject. The link appears on the publication that uses the answer: paste that address as the live link.', null),
  ('sourceofsources.com', 'both', array['qa_submission']::text[], 'Answer the journalist requests that fit the client''s subject. The link appears on the publication that uses the answer: paste that address as the live link.', null),
  ('helpab2bwriter.com', 'both', array['qa_submission']::text[], 'Answer the journalist requests that fit the client''s subject. The link appears on the publication that uses the answer: paste that address as the live link.', null),
  ('sourcebottle.com', 'both', array['qa_submission']::text[], 'Answer the journalist requests that fit the client''s subject. The link appears on the publication that uses the answer: paste that address as the live link.', null)
) as v(site_key, cadence, types, rules_note, warnings)
join public.directories d on d.site_key = v.site_key
where c.directory_id = d.id;

update public.backlink_catalog c set warnings = v.warnings
from (values
  ('vocal.media', 'Its terms allow personal, non-commercial stories only; anything like an advert is flagged.'),
  ('producthunt.com', 'For a real product launch only. Product pages checked were marked "don''t index" with nofollow links.')
) as v(site_key, warnings)
join public.directories d on d.site_key = v.site_key
where c.directory_id = d.id and c.warnings is null;

-- 2. Researched weekly sites.
insert into public.directories (site_key, domain, rank_target, name, type, type_source, submit_url, cost_type)
values
  ('outsourceaccelerator.com', 'outsourceaccelerator.com', 'outsourceaccelerator.com', 'Outsource Accelerator (The Source)', 'guest_post', 'seed', 'https://www.outsourceaccelerator.com/articles/publish-your-article-on-the-source/', 'unknown'),
  ('bizcommunity.com', 'bizcommunity.com', 'bizcommunity.com', 'Bizcommunity', 'guest_post', 'seed', 'https://www.bizcommunity.com/TestSubmitNewsContributorGuidelines.html', 'free'),
  ('smesouthafrica.co.za', 'smesouthafrica.co.za', 'smesouthafrica.co.za', 'SME South Africa', 'guest_post', 'seed', 'https://smesouthafrica.co.za/write-for-us/', 'unknown'),
  ('tycoon.ph', 'tycoon.ph', 'tycoon.ph', 'Tycoon Philippines', 'guest_post', 'seed', 'https://tycoon.ph/contribute/', 'unknown'),
  ('contactcenterpipeline.com', 'contactcenterpipeline.com', 'contactcenterpipeline.com', 'Contact Center Pipeline', 'guest_post', 'seed', 'https://www.contactcenterpipeline.com/write-for-us/', 'unknown'),
  ('cxm.world', 'cxm.world', 'cxm.world', 'CXM (Customer Experience Magazine)', 'guest_post', 'seed', 'https://cxm.world/customer-experience/editorial-guidelines-for-contributors-2026/', 'unknown'),
  ('cmswire.com', 'cmswire.com', 'cmswire.com', 'CMSWire Contributor Community', 'guest_post', 'seed', 'https://www.cmswire.com/about-us/contributor-guidelines/', 'unknown'),
  ('calbrokermag.com', 'calbrokermag.com', 'calbrokermag.com', 'California Broker Magazine', 'guest_post', 'seed', 'https://www.calbrokermag.com/wp-content/uploads/2026/08/Write-for-Us-Guidelines_2026.pdf', 'unknown'),
  ('naifa.org', 'naifa.org', 'naifa.org', 'NAIFA Advisor Today', 'guest_post', 'seed', 'https://at.naifa.org/contribute', 'paid'),
  ('insurancethoughtleadership.com', 'insurancethoughtleadership.com', 'insurancethoughtleadership.com', 'Insurance Thought Leadership', 'guest_post', 'seed', 'https://www.insurancethoughtleadership.com/write-us', 'unknown'),
  ('ltcnews.com', 'ltcnews.com', 'ltcnews.com', 'LTC News contributors', 'guest_post', 'seed', 'https://www.ltcnews.com/contributors', 'unknown'),
  ('iconicmnl.com', 'iconicmnl.com', 'iconicmnl.com', 'Iconic MNL', 'guest_post', 'seed', 'https://iconicmnl.com/contact/', 'unknown'),
  ('villagepipol.com', 'villagepipol.com', 'villagepipol.com', 'Village Pipol', 'guest_post', 'seed', 'https://villagepipol.com/contact-us/', 'unknown'),
  ('wheninmanila.com', 'wheninmanila.com', 'wheninmanila.com', 'When In Manila', 'guest_post', 'seed', 'https://www.wheninmanila.com/partnerships/', 'paid')
on conflict (site_key) do nothing;

insert into public.backlink_catalog (directory_id, kind, category, name, home_url, submit_url, countries, reach, buyer,
  offering, industries, pricing, price_note, typical_link, priority, benefits, needs, how_to, warnings, sort,
  cadence, post_types, rules_note, rules_url)
select d.id, 'site', 'publishing', v.name, v.home_url, v.submit_url, v.countries, '{}', v.buyer, '{}', v.industries,
  v.pricing::public.catalog_pricing, v.price_note, v.typical_link::public.link_kind, v.priority,
  '{ranking,referral}', '{content}', v.how_to, v.warnings, v.sort, v.cadence,
  v.types::public.backlink_post_type[], v.rules_note, v.rules_url
from (values
  ('outsourceaccelerator.com', 'Outsource Accelerator (The Source)', 'https://www.outsourceaccelerator.com/articles/', 'https://www.outsourceaccelerator.com/articles/publish-your-article-on-the-source/', '{}'::text[], array['b2b']::text[], array['outsourc', 'bpo', 'offshor', 'virtual assistant', 'call centre', 'call center', 'remote team', 'sdr', 'sales development']::text[], 'freemium', 'A contributor profile is free; a paid partner programme adds extras.', 'nofollow', 2, '1. Create the free contributor profile (a person does this) and keep the company page up to date.
2. Write a helpful article about outsourcing, not about the client.
3. Submit it on the write-for-us page and wait for the review.', 'Links are nofollow by their own policy, and competitors are listed on the same site.'::text, 3000, 'both', array['guest_article', 'blog_submission']::text[], 'Original articles of 1,000 words or more about outsourcing or remote teams. No self-promotion, no copied text. Editors review each one.', 'https://www.outsourceaccelerator.com/write-for-us/'),
  ('bizcommunity.com', 'Bizcommunity', 'https://www.bizcommunity.com/ContributorArticles/196/1.html', 'https://www.bizcommunity.com/TestSubmitNewsContributorGuidelines.html', array['ZA']::text[], array['b2b']::text[], array['sales', 'marketing', 'human resources', 'recruit', 'staffing', 'outsourc', 'call centre', 'call center', 'customer', 'lead generation']::text[], 'free', 'Opinion pieces are free; a company press office is a paid service.', 'follow', 3, '1. Pick the section, for example HR, Marketing or Entrepreneurship.
2. Write 600 to 900 words in first person, as the named person from the business.
3. Email the section editor on the Submit News page with a short bio and photo.', null, 3010, 'weekly', array['guest_article', 'blog_submission']::text[], 'First-person opinion pieces or how-tos of 600 to 900 words, original and exclusive. Regular writers get a profile. Plan about one piece every two weeks.', 'https://www.bizcommunity.com/TestSubmitNewsContributorGuidelines.html'),
  ('smesouthafrica.co.za', 'SME South Africa', 'https://smesouthafrica.co.za/', 'https://smesouthafrica.co.za/write-for-us/', array['ZA']::text[], array['b2b']::text[], array['sales', 'marketing', 'human resources', 'recruit', 'staffing', 'outsourc', 'small business', 'lead generation']::text[], 'selection', 'No fee seen; the editors choose what runs.', 'follow', 3, '1. Send a short pitch with the form on the write-for-us page.
2. When accepted, send the article with a bio and photo.
3. Use UK spelling and link your sources.', 'They check for AI writing tools: a person writes this one.', 3020, 'weekly', array['guest_article']::text[], 'Original, exclusive articles for South African small businesses. One link to your own website is allowed. Promotional pieces are declined.', 'https://smesouthafrica.co.za/write-for-us/'),
  ('tycoon.ph', 'Tycoon Philippines', 'https://tycoon.ph/', 'https://tycoon.ph/contribute/', array['PH']::text[], array['b2b']::text[], array['small business', 'entrepreneur', 'marketing', 'human resources', 'outsourc', 'freelanc', 'franchis']::text[], 'selection', 'No fee seen; publication is not guaranteed.', 'unknown', 1, '1. Write a new article for Filipino business owners.
2. Add title ideas and a short author bio.
3. Email it to the address on the contribute page.', 'Few guest articles were seen lately, so ask first if they still take them.', 3030, 'weekly', array['guest_article']::text[], 'Original articles of at least 1,200 words, never published elsewhere, without self-promotion. Links go in the author box.', 'https://tycoon.ph/contribute/'),
  ('contactcenterpipeline.com', 'Contact Center Pipeline', 'https://www.contactcenterpipeline.com/', 'https://www.contactcenterpipeline.com/write-for-us/', array['US']::text[], array['b2b']::text[], array['call centre', 'call center', 'contact center', 'contact centre', 'customer service', 'customer support', 'bpo']::text[], 'selection', 'No fee stated; the editors choose.', 'follow', 2, '1. Read a few recent articles.
2. Send an idea to the editor.
3. Write it from real experience.', 'How often one company may write is not stated: ask the editor.', 3040, 'weekly', array['guest_article']::text[], 'Practical articles of 1,200 to 1,800 words from people who work in contact centers. No sales talk.', 'https://www.contactcenterpipeline.com/write-for-us/'),
  ('cxm.world', 'CXM (Customer Experience Magazine)', 'https://cxm.world/', 'https://cxm.world/customer-experience/editorial-guidelines-for-contributors-2026/', '{}'::text[], array['b2b']::text[], array['call centre', 'call center', 'contact center', 'contact centre', 'customer service', 'customer support', 'customer experience', 'bpo']::text[], 'selection', 'No fee stated for articles; advertising is separate.', 'follow', 2, '1. Email a short pitch to the editorial team.
2. When asked, write 800 to 1,200 words with subheadings.
3. Answer the edits quickly.', 'Replies can take two weeks. How often one company may write is not stated.', 3050, 'weekly', array['guest_article']::text[], 'Original ideas about customer or employee experience, 800 to 1,200 words in British English. The team edits them.', 'https://cxm.world/customer-experience/editorial-guidelines-for-contributors-2026/'),
  ('cmswire.com', 'CMSWire Contributor Community', 'https://www.cmswire.com/', 'https://www.cmswire.com/about-us/contributor-guidelines/', array['US']::text[], array['b2b']::text[], array['call centre', 'call center', 'contact center', 'contact centre', 'customer service', 'customer support', 'customer experience']::text[], 'selection', 'You apply to join; sponsored content is a separate paid route.', 'varies', 1, '1. The named expert applies on the contributor page.
2. Pitch an original how-to.
3. Never reuse text published elsewhere.', 'Hard to get into: junior or promotional writers are refused.', 3060, 'weekly', array['guest_article']::text[], 'Senior practitioners only, about one article a month. Written only for CMSWire, never about your own company.', 'https://www.cmswire.com/about-us/contributor-guidelines/'),
  ('calbrokermag.com', 'California Broker Magazine', 'https://www.calbrokermag.com/', 'https://www.calbrokermag.com/wp-content/uploads/2026/08/Write-for-Us-Guidelines_2026.pdf', array['US']::text[], '{}'::text[], array['insurance', 'medicare', 'annuit', 'employee benefits']::text[], 'selection', 'No fee stated for articles; advertorials are paid.', 'follow', 2, '1. Read the 2026 guidelines and the editorial calendar.
2. Email the topic to the publisher.
3. Send the article with a bio and headshot, by the 10th of the month before.', 'Readers are insurance brokers in California, not families looking for a policy.', 3070, 'weekly', array['guest_article']::text[], 'Articles of about 1,000 words. The bio at the end can name the company and its website; no promotion in the text.', 'https://www.calbrokermag.com/wp-content/uploads/2026/08/Write-for-Us-Guidelines_2026.pdf'),
  ('naifa.org', 'NAIFA Advisor Today', 'https://at.naifa.org/', 'https://at.naifa.org/contribute', array['US']::text[], '{}'::text[], array['insurance', 'medicare', 'annuit', 'financial advis', 'retirement']::text[], 'membership', 'For NAIFA members; others ask partners@naifa.org.', 'follow', 1, '1. Check that the licensed agent is a NAIFA member.
2. Write an educational piece of 400 to 750 words.
3. Send it with a short bio, as the contribute page says.', 'Needs a NAIFA membership. Readers are insurance and finance professionals.', 3080, 'weekly', array['guest_article']::text[], 'Members send articles of 400 to 750 words or videos of 2 to 3 minutes. No product marketing; the bio may name the company.', 'https://at.naifa.org/contribute'),
  ('insurancethoughtleadership.com', 'Insurance Thought Leadership', 'https://www.insurancethoughtleadership.com/', 'https://www.insurancethoughtleadership.com/write-us', array['US']::text[], '{}'::text[], array['insurance']::text[], 'selection', 'No fee is mentioned.', 'follow', 1, '1. The licensed expert fills in the form and states their experience.
2. Offer a useful article or an existing blog post.', 'A small agency without known expertise may be refused. Readers are people who work in insurance.', 3090, 'weekly', array['guest_article', 'blog_sharing']::text[], 'Experts apply with a form. They take original pieces and may republish an existing article. Ordinary guest-post requests are refused.', 'https://www.insurancethoughtleadership.com/write-us'),
  ('ltcnews.com', 'LTC News contributors', 'https://www.ltcnews.com/', 'https://www.ltcnews.com/contributors', array['US']::text[], array['b2c']::text[], array['long-term care', 'insurance', 'medicare', 'retirement', 'senior']::text[], 'selection', 'No price for contributors is shown; sponsored articles are paid.', 'follow', 2, '1. Open the contributors page and press Become a Contributor.
2. Ask if it is free and if the bio can link to the agency.
3. Offer an educational article about long-term care.', 'It also sells insurance quotes and sponsored articles. A paid article needs a sponsored or nofollow mark.', 3100, 'weekly', array['guest_article']::text[], 'Contributors who know long-term care are invited to write. Full rules are not published, so ask first.', 'https://www.ltcnews.com/contributors'),
  ('iconicmnl.com', 'Iconic MNL', 'https://iconicmnl.com/health-and-wellness/beauty/', 'https://iconicmnl.com/contact/', array['PH']::text[], array['b2c']::text[], array['beauty', 'skincare', 'skin care', 'cosmetic', 'hair', 'wellness', 'fitness', 'travel', 'food', 'gadget']::text[], 'freemium', 'Guest posts and paid partnerships use the same email; no prices shown.', 'unknown', 2, '1. Email a guest post idea or a press release with original text and photos.
2. Ask if it is free and how the link is marked.', 'Ask how the link is marked. A paid post needs a sponsored or nofollow mark.', 3110, 'weekly', array['guest_article', 'blog_submission']::text[], 'The contact page invites press releases, guest posts and news tips by email. The editors choose.', 'https://iconicmnl.com/contact/'),
  ('villagepipol.com', 'Village Pipol', 'https://villagepipol.com/category/travel-and-lifestyle/health-and-beauty/', 'https://villagepipol.com/contact-us/', array['PH']::text[], array['b2c']::text[], array['beauty', 'skincare', 'skin care', 'cosmetic', 'wellness', 'fashion', 'lifestyle', 'entertainment']::text[], 'freemium', 'A press release email is given; no price is shown.', 'unknown', 1, '1. Copy the press release email from the contact page.
2. Send real news with images and the website link.
3. Check on the published page that the link works.', 'It covers many unrelated subjects. Check how the link is marked.', 3120, 'weekly', array['blog_submission']::text[], 'Press releases go to their own email address. Publication is not promised.', 'https://villagepipol.com/contact-us/'),
  ('wheninmanila.com', 'When In Manila', 'https://www.wheninmanila.com/category/fashion-beauty/', 'https://www.wheninmanila.com/partnerships/', array['PH']::text[], array['b2c']::text[], array['beauty', 'skincare', 'skin care', 'cosmetic', 'fashion', 'wellness', 'food', 'restaurant', 'travel', 'hotel']::text[], 'paid', 'Sold as partnerships; ask for the price.', 'unknown', 1, '1. Email the contact on the partnerships page.
2. Ask for the price, the sponsored label and how links are marked.
3. Agree on each article before sending anything.', 'Paid: the link needs a sponsored or nofollow mark, so it brings readers, not ranking. Get a manager''s OK for the cost.', 3130, 'weekly', array['blog_submission']::text[], 'Brand articles are sold, one at a time or monthly.', 'https://www.wheninmanila.com/partnerships/')
) as v(site_key, name, home_url, submit_url, countries, buyer, industries, pricing, price_note, typical_link,
        priority, how_to, warnings, sort, cadence, types, rules_note, rules_url)
join public.directories d on d.site_key = v.site_key
on conflict (directory_id) do nothing;

-- 3. Weak sites: known, switched off, with the reason.
insert into public.directories (site_key, domain, rank_target, name, type, type_source, cost_type)
values
  ('symbaloo.com', 'symbaloo.com', 'symbaloo.com', 'Symbaloo', 'other', 'seed', 'free'),
  ('band.us', 'band.us', 'band.us', 'BAND', 'community', 'seed', 'free'),
  ('mn.co', 'mn.co', 'mn.co', 'Mighty Networks groups', 'community', 'seed', 'free'),
  ('heyfreaks.com', 'heyfreaks.com', 'heyfreaks.com', 'Hey Freaks', 'community', 'seed', 'free'),
  ('postimg.cc', 'postimg.cc', 'postimg.cc', 'Postimages', 'other', 'seed', 'free'),
  ('freeimage.host', 'freeimage.host', 'freeimage.host', 'Freeimage.host', 'other', 'seed', 'free'),
  ('ibb.co', 'ibb.co', 'ibb.co', 'ImgBB', 'other', 'seed', 'free'),
  ('gifyu.com', 'gifyu.com', 'gifyu.com', 'Gifyu', 'other', 'seed', 'free'),
  ('luma.com', 'luma.com', 'luma.com', 'Luma events', 'community', 'seed', 'free')
on conflict (site_key) do nothing;

insert into public.backlink_catalog (directory_id, kind, category, name, home_url, pricing, typical_link, priority,
  warnings, sort, active, cadence, post_types)
select d.id, 'site', 'community', v.name, 'https://' || v.site_key || '/', 'free', 'none', 1, v.warnings, v.sort, false,
  'weekly', array[v.type]::public.backlink_post_type[]
from (values
  ('symbaloo.com', 'Symbaloo', 'blog_sharing', 'Pages are marked "don''t index" and show no real link, so a post here gives nothing.', 4000),
  ('band.us', 'BAND', 'community_post', 'Posts sit behind a sign-up wall, so Google and readers can''t see the link.', 4010),
  ('mn.co', 'Mighty Networks groups', 'community_post', 'The groups checked were marked "don''t index" and showed no link.', 4020),
  ('heyfreaks.com', 'Hey Freaks', 'community_post', 'The posts checked were gone.', 4030),
  ('postimg.cc', 'Postimages', 'image_sharing', 'An image host, not a site about any subject. Links are nofollow.', 4040),
  ('freeimage.host', 'Freeimage.host', 'image_sharing', 'An image host. The address shows as text only, not as a link.', 4050),
  ('ibb.co', 'ImgBB', 'image_sharing', 'An image host. The address shows as text only, not as a link.', 4060),
  ('gifyu.com', 'Gifyu', 'image_sharing', 'An image host. The address shows as text only, not as a link.', 4070),
  ('luma.com', 'Luma events', 'other', 'Links are nofollow and it is only right for a real event.', 4080)
) as v(site_key, name, type, warnings, sort)
join public.directories d on d.site_key = v.site_key
on conflict (directory_id) do nothing;
