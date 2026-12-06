-- The public `order-references` bucket accepts uploads from anyone (a
-- customer attaches inspiration photos before they have an account or an
-- order). Until now it accepted any file of any size — so it could be used to
-- host arbitrary files on Sophie's storage. Restrict it to images, max 15 MB.
--
-- 15 MB is generous on purpose: the order form compresses photos to ~1600px
-- JPEGs in the browser first, but falls back to uploading the original when
-- it can't decode it (e.g. an iPhone HEIC photo in Chrome), and those
-- originals must still go through.

update storage.buckets
set file_size_limit = 15 * 1024 * 1024,
    allowed_mime_types = array['image/*']
where id = 'order-references';
