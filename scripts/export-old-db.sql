SELECT json_build_object(
         'source_id',    s.id::text,
         'title',        btrim(s.title),
         'alt_title',    nullif(btrim(coalesce(s."altTitle", '')), ''),
         'lyrics',       s.lyrics,
         'language',     'el',
         'release_year', CASE WHEN s.year ~ '^[0-9]{4}$' THEN s.year::int END,
         'credits',      (
           SELECT coalesce(json_agg(
                    json_build_object(
                      'name', btrim(concat_ws(' ', p."firstName", p."lastName")),
                      'role', sp.role
                    )
                    ORDER BY sp.role, sp."songToPersonId"
                  ), '[]'::json)
           FROM song_to_person sp
           JOIN person p ON p.id = sp."personId"
           WHERE sp."songId" = s.id
         )
       )
FROM song s
ORDER BY s.id;
