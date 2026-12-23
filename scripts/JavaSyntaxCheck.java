import com.sun.source.util.JavacTask;
import javax.tools.*;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** v3.151 轻量 Java 语法检查：只调用 javac parse 阶段，不解析符号，可作为 javalang 缺失时的兜底。 */
public final class JavaSyntaxCheck {
    public static void main(String[] args) throws Exception {
        if (args.length == 0) { System.err.println("no java files"); System.exit(2); }
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        if (compiler == null) { System.err.println("JDK compiler unavailable"); System.exit(2); }
        DiagnosticCollector<JavaFileObject> diags = new DiagnosticCollector<JavaFileObject>();
        StandardJavaFileManager fm = compiler.getStandardFileManager(diags, null, StandardCharsets.UTF_8);
        List<File> files = new ArrayList<File>();
        for (String a : args) files.add(new File(a));
        Iterable<? extends JavaFileObject> units = fm.getJavaFileObjectsFromFiles(files);
        JavacTask task = (JavacTask) compiler.getTask(null, fm, diags, Arrays.asList("-proc:none"), null, units);
        task.parse();
        boolean bad = false;
        for (Diagnostic<? extends JavaFileObject> d : diags.getDiagnostics()) {
            if (d.getKind() == Diagnostic.Kind.ERROR) {
                bad = true;
                System.err.println((d.getSource() == null ? "?" : d.getSource().getName()) + ":" + d.getLineNumber() + ": " + d.getMessage(null));
            }
        }
        fm.close();
        System.exit(bad ? 1 : 0);
    }
}