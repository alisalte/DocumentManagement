using System.Globalization;
using System.Text;

// Minimal, dependency-free PDF writer for scanned pages.
//
// Every page is already a plain JPEG (the agent normalizes driver output at scan time),
// so building a PDF is just embedding those JPEG bytes with the DCTDecode filter —
// no image decoding, no re-encoding, no GDI+, no PdfSharp. Any valid JPEG in, valid PDF out.
static class SimplePdfWriter
{
    public sealed record JpegPage(byte[] Jpeg, double DpiX, double DpiY);

    public static byte[] BuildPdf(IReadOnlyList<JpegPage> pages)
    {
        if (pages.Count == 0) throw new ArgumentException("At least one page is required");

        using var ms = new MemoryStream();
        // Object numbers: 1 = catalog, 2 = page tree, then 3 objects per page
        // (page dict, image XObject, content stream) → 2 + 3N objects total.
        var offsets = new long[2 + pages.Count * 3];

        void Ascii(string text) => ms.Write(Encoding.ASCII.GetBytes(text));
        void BeginObject(int number)
        {
            offsets[number - 1] = ms.Position;
            Ascii($"{number} 0 obj\n");
        }
        static string Num(double value) => value.ToString("0.##", CultureInfo.InvariantCulture);

        Ascii("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

        BeginObject(1);
        Ascii("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

        BeginObject(2);
        var kids = string.Join(" ", Enumerable.Range(0, pages.Count).Select(i => $"{3 + i * 3} 0 R"));
        Ascii($"<< /Type /Pages /Kids [{kids}] /Count {pages.Count} >>\nendobj\n");

        for (int i = 0; i < pages.Count; i++)
        {
            var page = pages[i];
            var (width, height, components) = ParseJpeg(page.Jpeg);
            double dpiX = page.DpiX > 0 ? page.DpiX : 300;
            double dpiY = page.DpiY > 0 ? page.DpiY : 300;
            // PDF page size in points (1/72 inch), derived from the scan resolution.
            double w = width / dpiX * 72.0;
            double h = height / dpiY * 72.0;

            int pageObj = 3 + i * 3;
            int imageObj = pageObj + 1;
            int contentObj = pageObj + 2;

            BeginObject(pageObj);
            Ascii($"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {Num(w)} {Num(h)}] " +
                  $"/Resources << /XObject << /Im{i} {imageObj} 0 R >> >> " +
                  $"/Contents {contentObj} 0 R >>\nendobj\n");

            var colorSpace = components switch
            {
                1 => "/DeviceGray",
                4 => "/DeviceCMYK",
                _ => "/DeviceRGB",
            };
            BeginObject(imageObj);
            Ascii($"<< /Type /XObject /Subtype /Image /Width {width} /Height {height} " +
                  $"/ColorSpace {colorSpace} /BitsPerComponent 8 /Filter /DCTDecode " +
                  $"/Length {page.Jpeg.Length} >>\nstream\n");
            ms.Write(page.Jpeg);
            Ascii("\nendstream\nendobj\n");

            var content = $"q\n{Num(w)} 0 0 {Num(h)} 0 0 cm\n/Im{i} Do\nQ\n";
            BeginObject(contentObj);
            Ascii($"<< /Length {content.Length} >>\nstream\n{content}endstream\nendobj\n");
        }

        long xrefOffset = ms.Position;
        Ascii($"xref\n0 {offsets.Length + 1}\n0000000000 65535 f \n");
        foreach (var offset in offsets)
        {
            Ascii($"{offset:D10} 00000 n \n");
        }
        Ascii($"trailer\n<< /Size {offsets.Length + 1} /Root 1 0 R >>\nstartxref\n{xrefOffset}\n%%EOF\n");
        return ms.ToArray();
    }

    // Reads pixel dimensions and channel count straight from the JPEG's SOF marker,
    // so the writer never needs an image library even for metadata.
    static (int Width, int Height, int Components) ParseJpeg(byte[] data)
    {
        if (data.Length < 4 || data[0] != 0xFF || data[1] != 0xD8)
        {
            throw new InvalidDataException("Not a JPEG stream");
        }
        int pos = 2;
        while (pos + 3 < data.Length)
        {
            if (data[pos] != 0xFF)
            {
                pos++;
                continue;
            }
            byte marker = data[pos + 1];
            if (marker == 0xFF)
            {
                pos++;
                continue;
            }
            // Standalone markers carry no length/payload.
            if (marker is 0x01 or >= 0xD0 and <= 0xD9)
            {
                pos += 2;
                continue;
            }
            int length = (data[pos + 2] << 8) | data[pos + 3];
            // Start-of-frame markers (baseline, progressive, lossless variants).
            if (marker is 0xC0 or 0xC1 or 0xC2 or 0xC3 or 0xC5 or 0xC6 or 0xC7
                or 0xC9 or 0xCA or 0xCB or 0xCD or 0xCE or 0xCF)
            {
                int height = (data[pos + 5] << 8) | data[pos + 6];
                int width = (data[pos + 7] << 8) | data[pos + 8];
                int components = data[pos + 9];
                return (width, height, components);
            }
            if (marker == 0xDA) break; // start of scan: no SOF found before image data
            pos += 2 + length;
        }
        throw new InvalidDataException("JPEG frame header (SOF) not found");
    }
}
