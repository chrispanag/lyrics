package imaging_test

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"testing"

	"github.com/christos/lyrics/backend/internal/imaging"
	"github.com/christos/lyrics/backend/internal/testutil"
)

func TestNormalizeProducesJPEG(t *testing.T) {
	out, contentType, err := imaging.Normalize(testutil.SolidPNG(t, 48, 48, testutil.Opaque))
	if err != nil {
		t.Fatalf("Normalize: %v", err)
	}
	if contentType != "image/jpeg" {
		t.Errorf("content type = %q, want image/jpeg", contentType)
	}

	cfg, format, err := image.DecodeConfig(bytes.NewReader(out))
	if err != nil {
		t.Fatalf("decode result: %v", err)
	}
	if format != "jpeg" {
		t.Errorf("format = %q, want jpeg", format)
	}
	if cfg.Width != 48 || cfg.Height != 48 {
		t.Errorf("size = %dx%d, want 48x48", cfg.Width, cfg.Height)
	}
}

func TestNormalizeCropsAndShrinksToACenteredSquare(t *testing.T) {
	fixtures := map[string]func(width, height int) []byte{
		"png": func(width, height int) []byte {
			return testutil.SolidPNG(t, width, height, testutil.Opaque)
		},
		"jpeg": func(width, height int) []byte { return testutil.SolidJPEG(t, width, height) },
	}

	for name, fixture := range fixtures {
		for _, size := range [][2]int{
			{1000, 500},
			{60, 240},
			{33, 33},
			{imaging.MaxDimension, imaging.MaxDimension},
		} {
			out, _, err := imaging.Normalize(fixture(size[0], size[1]))
			if err != nil {
				t.Fatalf("Normalize(%s %dx%d): %v", name, size[0], size[1], err)
			}

			cfg, _, err := image.DecodeConfig(bytes.NewReader(out))
			if err != nil {
				t.Fatalf("decode result: %v", err)
			}
			want := min(size[0], size[1], imaging.StoredEdge)
			if cfg.Width != want || cfg.Height != want {
				t.Errorf("Normalize(%s %dx%d) = %dx%d, want %dx%d",
					name, size[0], size[1], cfg.Width, cfg.Height, want, want)
			}
		}
	}
}

func TestNormalizeCropsBeforeShrinkingANonSquarePicture(t *testing.T) {
	const band = imaging.MaxDimension / 3

	out, _, err := imaging.Normalize(testutil.BandsPNG(t, band,
		color.NRGBA{R: 0xff, A: 0xff},
		color.NRGBA{R: 0x80, G: 0x80, B: 0x80, A: 0xff},
		color.NRGBA{B: 0xff, A: 0xff},
	))
	if err != nil {
		t.Fatalf("Normalize: %v", err)
	}

	decoded, err := jpeg.Decode(bytes.NewReader(out))
	if err != nil {
		t.Fatalf("decode result: %v", err)
	}
	if got := decoded.Bounds(); got.Dx() != imaging.StoredEdge || got.Dy() != imaging.StoredEdge {
		t.Errorf("size = %dx%d, want %dx%d",
			got.Dx(), got.Dy(), imaging.StoredEdge, imaging.StoredEdge)
	}

	const mid = imaging.StoredEdge / 2
	for _, x := range []int{imaging.StoredEdge / 8, mid, imaging.StoredEdge * 7 / 8} {
		r, g, b, _ := decoded.At(x, mid).RGBA()
		if r < 0x4000 || r > 0xc000 || g < 0x4000 || g > 0xc000 || b < 0x4000 || b > 0xc000 {
			t.Errorf("(%d,%d) = (r=%d g=%d b=%d), want the middle band's mid-gray",
				x, mid, r, g, b)
		}
	}
}

func TestNormalizeKeepsAnOpaqueSourcesPixels(t *testing.T) {
	out, _, err := imaging.Normalize(testutil.SolidJPEG(t, 16, 16))
	if err != nil {
		t.Fatalf("Normalize: %v", err)
	}

	decoded, err := jpeg.Decode(bytes.NewReader(out))
	if err != nil {
		t.Fatalf("decode result: %v", err)
	}
	r, _, _, _ := decoded.At(8, 8).RGBA()
	if r < 0x4000 || r > 0xc000 {
		t.Errorf("center pixel luminance = %d, want the fixture's mid-gray", r)
	}
}

func TestNormalizeFlattensTransparencyOntoWhite(t *testing.T) {
	for _, edge := range []int{8, imaging.StoredEdge * 2} {
		transparent := testutil.SolidPNG(t, edge, edge, color.NRGBA{})

		out, _, err := imaging.Normalize(transparent)
		if err != nil {
			t.Fatalf("Normalize(%dx%d): %v", edge, edge, err)
		}

		decoded, err := jpeg.Decode(bytes.NewReader(out))
		if err != nil {
			t.Fatalf("decode result: %v", err)
		}
		center := decoded.Bounds().Dx() / 2
		r, g, b, a := decoded.At(center, center).RGBA()
		if r < 0xf000 || g < 0xf000 || b < 0xf000 || a != 0xffff {
			t.Errorf("transparent %dx%d pixel became (%d, %d, %d, %d), want opaque white",
				edge, edge, r, g, b, a)
		}
	}
}

func TestNormalizeRefusals(t *testing.T) {
	tests := []struct {
		name string
		data func(testing.TB) []byte
		want error
	}{
		{
			name: "nothing",
			data: func(testing.TB) []byte { return nil },
			want: imaging.ErrUnsupported,
		},
		{
			name: "not an image",
			data: func(testing.TB) []byte { return []byte("text pretending to be a picture") },
			want: imaging.ErrUnsupported,
		},
		{
			name: "a format no decoder is registered for",
			data: func(testing.TB) []byte { return []byte("GIF89a\x01\x00\x01\x00\x00\x00\x00;") },
			want: imaging.ErrUnsupported,
		},
		{
			name: "wider than the limit",
			data: func(tb testing.TB) []byte {
				tb.Helper()
				return testutil.SolidPNG(tb, imaging.MaxDimension+1, 4, testutil.Opaque)
			},
			want: imaging.ErrTooLarge,
		},
		{
			name: "taller than the limit",
			data: func(tb testing.TB) []byte {
				tb.Helper()
				return testutil.SolidPNG(tb, 4, imaging.MaxDimension+1, testutil.Opaque)
			},
			want: imaging.ErrTooLarge,
		},
		{
			name: "more bytes than the cap",
			data: func(testing.TB) []byte { return make([]byte, imaging.MaxBytes+1) },
			want: imaging.ErrTooLarge,
		},
		{
			name: "a header declaring a bomb",
			data: func(testing.TB) []byte { return testutil.PNGHeader(20000, 20000) },
			want: imaging.ErrTooLarge,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if _, _, err := imaging.Normalize(tt.data(t)); !errors.Is(err, tt.want) {
				t.Errorf("Normalize(%s) = %v, want %v", tt.name, err, tt.want)
			}
		})
	}
}
