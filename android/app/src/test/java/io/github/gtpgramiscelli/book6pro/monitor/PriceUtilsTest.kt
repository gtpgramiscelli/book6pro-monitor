package io.github.gtpgramiscelli.book6pro.monitor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PriceUtilsTest {

    @Test
    fun parseBrlPriceHandlesBrazilianAndJsonFormats() {
        assertEquals(10784.99, PriceUtils.parseBrlPrice("R$ 10.784,99")!!, 0.001)
        assertEquals(10349.0, PriceUtils.parseBrlPrice("10.349")!!, 0.001)
        assertEquals(12869.10, PriceUtils.parseBrlPrice("R$\u00a012.869,10")!!, 0.001)
        assertEquals(8254.70, PriceUtils.parseBrlPrice("8254.70")!!, 0.001)
        assertEquals(14299.0, PriceUtils.parseBrlPrice("14299")!!, 0.001)
        assertNull(PriceUtils.parseBrlPrice("sem preço"))
    }

    @Test
    fun formatBrlProducesBrazilianCurrency() {
        assertEquals("R$ 10.784,99", PriceUtils.formatBrl(10784.99))
        assertEquals("R$ 8.254,70", PriceUtils.formatBrl(8254.7))
        assertEquals("-R$ 825,47", PriceUtils.formatBrl(-825.47))
    }

    @Test
    fun computeBuyZoneDetectsInAndOutOfZone() {
        val inZone = PriceUtils.computeBuyZone(8800.0, 9080.17)
        assertTrue(inZone.inBuyZone)
        assertEquals(-280.17, inZone.gapBrl, 0.01)

        val above = PriceUtils.computeBuyZone(10349.0, 9080.17)
        assertFalse(above.inBuyZone)
        assertEquals(1268.83, above.gapBrl, 0.01)
        assertEquals(13.97, above.gapPct, 0.01)
    }

    @Test
    fun matchesTargetModelRejectsWrongVariantsAndBundles() {
        assertTrue(PriceUtils.matchesTargetModel("Samsung Galaxy Book6 Pro 16\" Ultra X7 32GB 1TB", "NP960XJG-LG1BR"))
        assertTrue(PriceUtils.matchesTargetModel("Notebook Samsung Book6 Pro", null, "7892509150347"))

        // Rejected variants
        assertFalse(PriceUtils.matchesTargetModel("Galaxy Book6 Pro 14 AMOLED 32GB 1TB", "NP960XJG-LG1BR"))
        assertFalse(PriceUtils.matchesTargetModel("Galaxy Book6 Pro 16\" 32GB 512GB SSD", "NP960XJG-LG1BR"))
        assertFalse(PriceUtils.matchesTargetModel("Galaxy Book6 Pro 16\" + Galaxy Buds4 Pro", "NP960XJG-LG1BR"))
        assertFalse(PriceUtils.matchesTargetModel("Galaxy Book6 Pro 360 16\" 32GB 1TB"))
        assertFalse(PriceUtils.matchesTargetModel("Galaxy Book5 Pro 16\" 32GB 1TB"))
        assertFalse(PriceUtils.matchesTargetModel("Galaxy Book6 Pro 16\" Seminovo Vitrine", "NP960XJG-LG1BR"))
        assertFalse(PriceUtils.matchesTargetModel("Galaxy Book6 Pro 16\" Ultra 7 355 16GB"))
    }

    @Test
    fun unwrapAffiliateUrlDecodesAwinAndFixesAmazonDoubleQuestionMark() {
        val awin = "https://www.awin1.com/cread.php?awinmid=25539&amp;ued=https%3A%2F%2Fshop.samsung.com%2Fbr%2Fbook6%2Fp"
        assertEquals("https://shop.samsung.com/br/book6/p", PriceUtils.unwrapAffiliateUrl(awin, "https://fallback"))

        val qncAmazon = "https://www.amazon.com.br/dp/B0HFQJ122F?smid=AYL0JDS9UIFWO&#038;th=1?tag=notebook0154-20"
        assertEquals(
            "https://www.amazon.com.br/dp/B0HFQJ122F?smid=AYL0JDS9UIFWO&th=1&tag=notebook0154-20",
            PriceUtils.unwrapAffiliateUrl(qncAmazon, "https://fallback")
        )
    }

    @Test
    fun compareSemverHandlesPrereleasesProperly() {
        assertTrue(PriceUtils.compareSemver("2.0.0", "1.0.0") > 0)
        assertTrue(PriceUtils.compareSemver("2.0.0", "2.0.0-beta.1") > 0)
        assertTrue(PriceUtils.compareSemver("2.0.0-beta.1", "2.0.0") < 0)
        assertEquals(0, PriceUtils.compareSemver("v2.0.0", "2.0.0"))
        assertTrue(PriceUtils.compareSemver("2.1.0", "2.0.9") > 0)
    }

    @Test
    fun normalizeStoreNameHandlesQncAndAggregatorVariants() {
        assertEquals("Magazine Luiza (Loja Oficial Samsung)", PriceUtils.normalizeStoreName("Magazine"))
        assertEquals("Magazine Luiza (Loja Oficial Samsung)", PriceUtils.normalizeStoreName("Magalu"))
        assertEquals("Mercado Livre (Loja Oficial Samsung)", PriceUtils.normalizeStoreName("Mercado Livre"))
        assertEquals("Samsung Shop Brasil", PriceUtils.normalizeStoreName("Samsung BR"))
        assertEquals("Clube Samsung", PriceUtils.normalizeStoreName("Clube Samsung"))
        assertEquals("Inter Shop (Parceiro Samsung)", PriceUtils.normalizeStoreName("Inter Shop"))
        assertEquals("Amazon Brasil", PriceUtils.normalizeStoreName("Amazon"))
        assertEquals("Casas Bahia", PriceUtils.normalizeStoreName("Casas Bahia"))
    }
}
