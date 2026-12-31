import android.os.Binder;
import android.os.IBinder;
import java.lang.reflect.Method;

/**
 * Holds a partial wake lock while it runs, as an app does while it transcribes: with the screen
 * off the phone would otherwise suspend again and again, which stops the runners and takes CPU
 * cores away. The lock ends with the process; no setting is changed. Started with app_process.
 */
public final class Awake {
    public static void main(String[] arguments) throws Exception {
        IBinder power = (IBinder) Class.forName("android.os.ServiceManager").getMethod("getService", String.class).invoke(null, "power");
        Object manager = Class.forName("android.os.IPowerManager$Stub").getMethod("asInterface", IBinder.class).invoke(null, power);
        for (Method method : Class.forName("android.os.IPowerManager").getMethods()) {
            if (!method.getName().equals("acquireWakeLock")) continue;
            // (lock, flags, tag, package, workSource, historyTag, displayId, callback), the end differs by version
            Class<?>[] types = method.getParameterTypes();
            Object[] values = new Object[types.length];
            int strings = 0, integers = 0;
            for (int i = 0; i < types.length; i++) {
                if (types[i] == IBinder.class) values[i] = new Binder();
                else if (types[i] == int.class) values[i] = integers++ == 0 ? 1 /* PARTIAL_WAKE_LOCK */ : -1 /* no display */;
                else if (types[i] == String.class) values[i] = new String[] {"tw-bench", "com.android.shell", null}[Math.min(strings++, 2)];
            }
            method.invoke(manager, values);
            System.out.println("awake");
            Thread.sleep(Long.MAX_VALUE);
        }
        throw new IllegalStateException("no acquireWakeLock");
    }
}
