// The API returns English sentences, including for individual fields.
// Unrecognized failures use the translated fallback for the operation.
const errors = new Map<string, string>([
  ["You already have a list with that name.", "Έχετε ήδη λίστα με αυτό το όνομα."],
  [
    "Your default list cannot be deleted.",
    "Δεν μπορείτε να διαγράψετε την προεπιλεγμένη λίστα σας.",
  ],
  ["List was not found.", "Η λίστα δεν βρέθηκε."],
  ["A name is required.", "Συμπληρώστε το όνομα."],
  ["Name is required.", "Συμπληρώστε το όνομα."],
  ["The name is too long.", "Το όνομα είναι πολύ μεγάλο."],
  ["Name is too long.", "Το όνομα είναι πολύ μεγάλο."],
  ["Name must contain letters or numbers.", "Το όνομα πρέπει να περιέχει γράμματα ή αριθμούς."],
  ["That genre already exists.", "Αυτό το είδος υπάρχει ήδη."],
  ["Another genre already uses that name.", "Υπάρχει ήδη είδος με αυτό το όνομα."],
  [
    "This is the only admin account. Promote another admin first.",
    "Είναι ο μόνος λογαριασμός διαχειριστή. Ορίστε πρώτα άλλον διαχειριστή.",
  ],
  ["Enter a valid email address.", "Συμπληρώστε μια έγκυρη διεύθυνση email."],
  ["Display name is too long.", "Το εμφανιζόμενο όνομα είναι πολύ μεγάλο."],
  ["An account with that email already exists.", "Υπάρχει ήδη λογαριασμός με αυτό το email."],
  [
    "Password must be at least 8 characters.",
    "Ο κωδικός πρόσβασης πρέπει να περιέχει τουλάχιστον 8 χαρακτήρες.",
  ],
  ["Password is too long.", "Ο κωδικός πρόσβασης είναι πολύ μεγάλος."],
  ["The authentication service is unavailable.", "Η υπηρεσία σύνδεσης δεν είναι διαθέσιμη."],
  [
    "Too many picture uploads. Please try again shortly.",
    "Έχετε ανεβάσει πολλές φωτογραφίες. Δοκιμάστε ξανά σε λίγο.",
  ],
  ["That picture is too large.", "Η φωτογραφία είναι πολύ μεγάλη."],
  ["That file is not a picture we can read.", "Δεν ήταν δυνατή η ανάγνωση της εικόνας."],
  ["Choose a JPEG or PNG image.", "Επιλέξτε εικόνα JPEG ή PNG."],
  ["Title is required.", "Συμπληρώστε τον τίτλο."],
  ["Title is too long.", "Ο τίτλος είναι πολύ μεγάλος."],
  ["Lyrics are too long.", "Το κείμενο των στίχων είναι πολύ μεγάλο."],
  [
    'Language must be a two-letter code such as "el" or "en".',
    "Χρησιμοποιήστε κωδικό γλώσσας δύο γραμμάτων, όπως el ή en.",
  ],
  ["Notes are too long.", "Οι σημειώσεις είναι πολύ μεγάλες."],
  ["Too many genres.", "Επιλέξτε λιγότερα είδη."],
  [
    "A selected genre no longer exists. Refresh the genre choices and try again.",
    "Ένα από τα επιλεγμένα είδη δεν υπάρχει πλέον. Ανανεώστε τα είδη και δοκιμάστε ξανά.",
  ],
  ["Not a recognizable YouTube link.", "Ο σύνδεσμος YouTube δεν αναγνωρίζεται."],
  ["Too many credits.", "Μειώστε τον αριθμό των συντελεστών."],
  ["Role must be composer or lyricist.", "Επιλέξτε συνθέτη ή στιχουργό."],
  ["Either person_id or name is required.", "Επιλέξτε πρόσωπο ή συμπληρώστε ένα όνομα."],
  ["Too many recordings.", "Μειώστε τον αριθμό των ηχογραφήσεων."],
  ["Too many performers.", "Μειώστε τον αριθμό των ερμηνευτών."],
  [
    "At most one recording can be marked as the first.",
    "Μόνο μία ηχογράφηση μπορεί να οριστεί ως πρώτη εκτέλεση.",
  ],
  ["Label is too long.", "Η ονομασία είναι πολύ μεγάλη."],
  [
    "Release year must be between 1000 and 2200.",
    "Το έτος κυκλοφορίας πρέπει να είναι μεταξύ 1000 και 2200.",
  ],
]);

export function apiError(message: string, fallback: string) {
  const limits = /^Use a picture under (\d+) KB, at most (\d+) pixels on each side\.$/.exec(
    message,
  );
  if (limits)
    return `Επιλέξτε φωτογραφία μικρότερη από ${limits[1]} KB και έως ${limits[2]} pixel σε κάθε πλευρά.`;
  return errors.get(message) ?? fallback;
}
