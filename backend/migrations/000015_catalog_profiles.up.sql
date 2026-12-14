ALTER TABLE people
  ADD COLUMN bio text NOT NULL DEFAULT '',
  ADD COLUMN nicknames text[] NOT NULL DEFAULT '{}',
  ADD COLUMN birth_date text NOT NULL DEFAULT '',
  ADD COLUMN death_date text NOT NULL DEFAULT '',
  ADD COLUMN photo bytea,
  ADD COLUMN photo_updated_at timestamptz,
  ADD CONSTRAINT people_photo_version CHECK ((photo IS NULL) = (photo_updated_at IS NULL));

ALTER TABLE genres ADD COLUMN description text NOT NULL DEFAULT '';

-- Move the existing introductions into editable records.
UPDATE genres SET description = 'Στα ρεμπέτικα, μια γειτονιά, ένα λιμάνι ή ένα μικρό όνομα αρκούν για να αρχίσει μια ιστορία. Στους στίχους τους συναντάμε τον έρωτα, τη φτώχεια, την ξενιτιά και το γλέντι.' WHERE name = 'Ρεμπέτικο';
UPDATE genres SET description = 'Ένα γράμμα που δεν έφτασε, μια αγάπη που τελείωσε, μια νύχτα που δεν λέει να περάσει. Το λαϊκό τραγούδι δίνει φωνή στις χαρές και στα παράπονα της καθημερινής ζωής.' WHERE name = 'Λαϊκό';
UPDATE genres SET description = 'Στο έντεχνο τραγούδι, ο λόγος του ποιητή συναντά τη μελωδία του συνθέτη. Δίπλα στα μελοποιημένα ποιήματα θα βρείτε στίχους γραμμένους εξαρχής για να τραγουδηθούν.' WHERE name = 'Έντεχνο';
UPDATE genres SET description = 'Στα νησιώτικα τραγούδια η θάλασσα άλλοτε φέρνει κοντά τους ανθρώπους κι άλλοτε τους χωρίζει. Στα δίστιχα του χορού χωράνε πειράγματα, παινέματα και λόγια αγάπης.' WHERE name = 'Νησιώτικο';
UPDATE genres SET description = 'Από τα τραγούδια του γάμου ως τα τραγούδια της ξενιτιάς, οι στίχοι περνούν από στόμα σε στόμα. Η ίδια ιστορία συχνά ταξιδεύει από τόπο σε τόπο με διαφορετικά λόγια.' WHERE name = 'Παραδοσιακό';
UPDATE genres SET description = 'Στην ελληνική ποπ, το ρεφρέν είναι συχνά το πρώτο που θυμόμαστε. Διαβάστε και τα κουπλέ που ξετυλίγουν την ιστορία πίσω από τη γνώριμη φράση.' WHERE name = 'Ποπ';
