import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.zip.*;

/** Cross-platform test helper: reads a ZIP with Java ZipInputStream (same API as Android import)
 *  and writes a ZIP with Java ZipOutputStream (same API as Android export). */
public class MigrationZipTool {
    static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder();
        for (byte x : b) sb.append(String.format(Locale.US, "%02x", x & 0xff));
        return sb.toString();
    }
    static String sha256(byte[] b) throws Exception {
        return hex(MessageDigest.getInstance("SHA-256").digest(b));
    }
    static String sha256(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(f)) {
            byte[] buf = new byte[65536]; int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
        }
        return hex(md.digest());
    }
    public static void main(String[] args) throws Exception {
        PrintStream out = new PrintStream(new FileOutputStream(FileDescriptor.out), true, "UTF-8");
        if (args.length < 2) throw new IllegalArgumentException("usage: read <zip> | write <zip> <dir>");
        if ("read".equals(args[0])) {
            File zip = new File(args[1]);
            int count = 0;
            ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zip)));
            try {
                byte[] buf = new byte[65536];
                ZipEntry e;
                while ((e = zis.getNextEntry()) != null) {
                    if (e.isDirectory()) continue;
                    ByteArrayOutputStream bos = new ByteArrayOutputStream();
                    int n;
                    while ((n = zis.read(buf)) > 0) bos.write(buf, 0, n);
                    byte[] data = bos.toByteArray();
                    out.println(e.getName() + "\t" + data.length + "\t" + sha256(data));
                    count++;
                    zis.closeEntry();
                }
            } finally { zis.close(); }
            out.println("__COUNT__\t" + count);
            if (count == 0) throw new IOException("empty zip");
        } else if ("write".equals(args[0])) {
            File outZip = new File(args[1]);
            File root = new File(args[2]);
            List<File> files = new ArrayList<File>();
            collect(root, files);
            Collections.sort(files, new Comparator<File>() {
                public int compare(File a, File b) {
                    String ra = root.toPath().relativize(a.toPath()).toString().replace('\\', '/');
                    String rb = root.toPath().relativize(b.toPath()).toString().replace('\\', '/');
                    return ra.compareTo(rb);
                }
            });
            ZipOutputStream zos = new ZipOutputStream(new BufferedOutputStream(new FileOutputStream(outZip)));
            try {
                byte[] buf = new byte[65536];
                for (File f : files) {
                    String rel = root.toPath().relativize(f.toPath()).toString().replace('\\', '/');
                    zos.putNextEntry(new ZipEntry(rel));
                    try (InputStream in = new FileInputStream(f)) {
                        int n;
                        while ((n = in.read(buf)) > 0) zos.write(buf, 0, n);
                    }
                    zos.closeEntry();
                }
                zos.finish();
            } finally { zos.close(); }
            out.println("__WROTE__\t" + files.size() + "\t" + outZip.length());
        } else throw new IllegalArgumentException("unknown mode: " + args[0]);
    }
    static void collect(File dir, List<File> out) {
        File[] fs = dir.listFiles();
        if (fs == null) return;
        for (File f : fs) {
            if (f.isDirectory()) collect(f, out);
            else if (f.isFile()) out.add(f);
        }
    }
}