package nl.muldernav.test;

import org.junit.Test;
import static org.junit.Assert.*;

public class ExportPolicyTest {
    @Test public void acceptsIntendedExportsAndRejectsOversizeOrExecutableFiles(){
        assertTrue(ExportPolicy.validSize(30000000));assertFalse(ExportPolicy.validSize(0));assertFalse(ExportPolicy.validSize(ExportPolicy.MAX_BYTES+1));
        assertTrue(ExportPolicy.validMime("text/csv"));assertTrue(ExportPolicy.validMime("video/webm"));assertFalse(ExportPolicy.validMime("text/html"));assertFalse(ExportPolicy.validMime("application/vnd.android.package-archive"));
    }
    @Test public void filenamesCannotEscapeTheUserChosenDestination(){
        String name=ExportPolicy.filename("../../private/a.csv");assertFalse(name.contains("/"));assertFalse(name.startsWith("."));
        assertEquals("MulderNav-export",ExportPolicy.filename("..."));assertTrue(ExportPolicy.filename("x".repeat(200)).length()<=100);
    }
}
