import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { ApiError, errorDetails, errorMessage } from "@/api/client";
import { SongStats } from "@/components/SongStatsSheet";
import { TestApp } from "@/test/app";
import { makeUser, makePopularity } from "@/test/handlers";
import { renderWithProviders } from "@/test/render";

import { resolveLocale } from "./locale";
import { searchCopy } from "./search";
import { messages } from "./messages";

describe("language preference", () => {
  it.each([undefined, "", "fr", "EL", "el", "constructor"])("uses Greek for %s", (value) => {
    expect(resolveLocale(value)).toBe("el");
  });
  it.each([null, makeUser()])(
    "switches the whole screen without losing the profile for %j",
    async (user) => {
      const oldLanguage = document.documentElement.lang;
      renderWithProviders(<TestApp />, { locale: "el", user, route: "/profile" });
      const greek = await screen.findByRole("radio", { name: "Ελληνικά" });
      expect(greek).toBeChecked();
      expect(screen.getByRole("navigation", { name: "Πλοήγηση" })).toBeInTheDocument();
      expect(document.title).toBe("Προφίλ — Songfolio");
      if (user) await userEvent.click(screen.getByRole("button", { name: "Αλλαγή ονόματος" }));
      await userEvent.click(screen.getByRole("radio", { name: "English" }));
      expect(document.documentElement.lang).toBe("en");
      expect(document.cookie).toContain("songfolio-locale=en");
      expect(document.title).toBe("Profile — Songfolio");
      expect(screen.getByRole("navigation", { name: "Navigation" })).toBeInTheDocument();
      if (user)
        expect(screen.getByRole("textbox", { name: "Display name" })).toHaveValue(
          user.display_name ?? "",
        );
      await userEvent.click(greek);
      expect(document.documentElement.lang).toBe("el");
      expect(document.cookie).toContain("songfolio-locale=el");
      document.documentElement.lang = oldLanguage;
    },
  );
  it("keeps the song filter independent from the interface language", async () => {
    renderWithProviders(<TestApp />, { locale: "el", route: "/?language=en" });
    expect(await screen.findByText("1 τραγούδι")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Φίλτρα, 1 σε χρήση" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(await dialog.findByRole("combobox", { name: "Γλώσσα" })).toHaveValue("en");
    expect(dialog.getByRole("option", { name: "Αγγλικά" })).toBeInTheDocument();
  });
  it("uses Greek numbers and inflections for reader statistics", () => {
    renderWithProviders(
      <SongStats
        popularity={makePopularity({ authenticated_clicks: 12345, list_users: 2, list_adds: 1 })}
      />,
      { locale: "el" },
    );
    expect(screen.getByText("12.345 από συνδεδεμένους χρήστες")).toBeInTheDocument();
    expect(screen.getByText("2 χρηστών")).toBeInTheDocument();
    expect(screen.getByText("μία φορά")).toBeInTheDocument();
  });
});

const { el, en } = messages;
describe("translated messages", () => {
  it("handles zero, one and several items", () => {
    expect([0, 1, 2].map(el.songCount)).toEqual(["0 τραγούδια", "1 τραγούδι", "2 τραγούδια"]);
    expect([1, 2].map(el.userCount)).toEqual(["1 χρήστης", "2 χρήστες"]);
    expect([1, 2].map(el.genreCount)).toEqual(["1 είδος", "2 είδη"]);
    expect(el.peopleCount(1)).toBe("1 χρήστη");
    expect(el.times(3)).toBe("3 φορές");
    expect(el.showRecordings(3)).toContain("3 ηχογραφήσεων");
    expect(el.backToList("Live", el.position(1, 3))).toBe("Πίσω στη λίστα «Live», 1 από 3");
    expect(el.listDescription(el.songCount(1))).toBe("Λίστα με 1 τραγούδι.");
    expect(el.listDescription(el.songCount(4), "Live")).toBe("Live — λίστα με 4 τραγούδια.");
  });
  it("names the affected record in confirmations and accessible labels", () => {
    const title = "Live <2026>";
    for (const text of [
      el.removeSong(title),
      el.removeGenre(title, el.songCount(2)),
      el.removeList(title),
      el.sharedList(title),
      el.privateList(title),
      el.renameItem(title),
      el.deleteItem(title),
      el.reorder(title),
      el.removeFromList(title),
      el.youtubeTitle(title),
      searchCopy.el.queryEmpty(title),
    ])
      expect(text).toContain(title);
    expect(el.performerName(2, 3)).toBe("Όνομα ερμηνευτή 2 στην ηχογράφηση 3");
    expect(el.removePerformer(2, 3)).toBe("Αφαίρεση ερμηνευτή 2 από την ηχογράφηση 3");
  });
  it("names the artist, genre and upload size in the catalog editor", () => {
    for (const t of [en, el]) {
      expect(t.editGenre("Ρεμπέτικο")).toContain("Ρεμπέτικο");
      expect(t.editRecord("Alice")).toContain("Alice");
      expect(t.choosePhoto(12)).toContain("12 MB");
    }
    expect(el.artistCount(1)).toBe("1 πρόσωπο");
    expect(el.artistCount(2)).toBe("2 πρόσωπα");
    expect(en.artistCount(1)).toBe("1 person");
    expect(en.artistCount(2)).toBe("2 people");
  });
  it("preserves the email address and numeric requirements", () => {
    const email = "sample@example.com";
    expect(el.codeSent(6, email)).toContain("6ψήφιο κωδικό στο sample@example.com");
    expect(el.sentTo(email)).toContain(email);
    expect(el.secondCodeSent(email)).toContain(email);
    expect(el.resendIn(13)).toContain("13 δευτ.");
    expect(el.roleFor(email)).toContain(email);
    expect(el.passwordRules.min_length(8)).toContain("8 χαρακτήρες");
    expect(el.passwordRules.max_length(40)).toContain("40 χαρακτήρες");
    expect(el.passwordRules.min_uppercase(1)).toContain("1 κεφαλαίο γράμμα");
    expect(el.passwordRules.min_lowercase(2)).toContain("2 πεζά γράμματα");
    expect(el.passwordRules.min_digits(1)).toContain("1 ψηφίο");
    expect(el.passwordRules.min_symbols(2)).toContain("2 σύμβολα");
    expect(el.passwordRules.unknown("check")).not.toContain("check");
  });
  it("localizes API details, preserves the field keys and falls back safely", () => {
    const error = new ApiError(422, "validation", "Unknown error", {
      "recordings[1].youtube_url": "Not a recognizable YouTube link.",
      title: "Title is required.",
      password: "Unexpected rule",
      other: "Unexpected error",
      image: "Use a picture under 512 KB, at most 1024 pixels on each side.",
    });
    expect(errorMessage(el, error, el.saveSongFailed)).toBe(el.saveSongFailed);
    expect(errorDetails(el, error)).toEqual({
      "recordings[1].youtube_url": "Ο σύνδεσμος YouTube δεν αναγνωρίζεται.",
      title: "Συμπληρώστε τον τίτλο.",
      password: el.passwordRejected,
      other: el.invalidField,
      image: "Επιλέξτε φωτογραφία μικρότερη από 512 KB και έως 1024 pixel σε κάθε πλευρά.",
    });
    expect(errorDetails(en, error)).toEqual(error.details);
  });
});
