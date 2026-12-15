package io.github.gtpgramiscelli.book6pro.monitor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LivePriceCheckerTest {

    private val ceiling = 9080.17

    @Test
    fun parseQncHtmlExtractsAllFourStoresWithCouponsAndInstallments() {
        val html = """
            <div>Última atualização: 14/dez às 10h15</div>
            <div class="all-prices-list">
              <div class="all-prices-item">
                <div class="store samsung"><a title="Ver na loja Samsung">Ir</a></div>
                <div class="lowest-price"><p><b><small>R$</small> 10.889</b></p></div>
                <div class="payment-details"><p class="coupon-code copy">MEUDESCONTO</p></div>
                <div class="cta"><a class="button small" href="#coupon-1-samsung">VER</a></div>
              </div>
              <div class="all-prices-item">
                <div class="store magazine"><a title="Ver na loja Magazine">Ir</a></div>
                <div class="lowest-price"><p><b><small>R$</small> 11.066</b></p></div>
                <div class="payment-details"><div class="has-installments"><p><b>10x</b> de R$ <b>1.189</b></p></div></div>
                <div class="cta"><a class="button small" href="https://www.magazineluiza.com.br/p/je85dd67k9/">VER</a></div>
              </div>
              <div class="all-prices-item">
                <div class="store mercadolivre"><a title="Ver na loja Mercado Livre">Ir</a></div>
                <div class="lowest-price"><p><b><small>R$</small> 11.519</b></p></div>
                <div class="payment-details"><p class="coupon-code copy">400 OFF</p></div>
                <div class="cta"><a class="button small" href="#coupon-2-ml">VER</a></div>
              </div>
              <div class="all-prices-item">
                <div class="store amazon"><a title="Ver na loja Amazon">Ir</a></div>
                <div class="lowest-price"><p><b><small>R$</small> 11.899</b></p></div>
                <div class="payment-details"><div class="has-installments"><p><b>12x</b> de R$ <b>991</b></p></div></div>
                <div class="cta"><a class="button small" href="https://www.amazon.com.br/dp/B0HFQJ122F?smid=X&#038;th=1?tag=abc">VER</a></div>
              </div>
            </div><!-- /.all-prices-list -->
            <script>
            var allCouponsData = {
              "#coupon-1-samsung":{"storeName":"Samsung","lowestPriceWithoutDiscounts":"12.869","lowestPrice":"10.889","couponCode":"MEUDESCONTO","affiliateUrl":"https:\/\/www.awin1.com\/cread.php?ued=https%3A%2F%2Fshop.samsung.com%2Fbr%2Fbook6%2Fp"},
              "#coupon-2-ml":{"storeName":"Mercado Livre","lowestPriceWithoutDiscounts":"11.899","lowestPrice":"11.519","couponCode":"400 OFF","affiliateUrl":"https:\/\/www.mercadolivre.com.br\/p\/MLB78224604"}
            };
            </script>
        """.trimIndent()

        val (offers, updated) = LivePriceChecker.parseQncHtml(html, ceiling)
        assertEquals(4, offers.size)
        assertNotNull(updated)

        val samsung = offers.first { it.store == "Samsung Shop Brasil" }
        assertEquals(10889.0, samsung.priceCashBrl!!, 0.01)
        assertEquals("MEUDESCONTO", samsung.coupon)
        assertEquals("https://shop.samsung.com/br/book6/p", samsung.url)

        val magalu = offers.first { it.store == "Magazine Luiza (Loja Oficial Samsung)" }
        assertEquals(11066.0, magalu.priceCashBrl!!, 0.01)
        assertEquals(10, magalu.installmentsMax)
        assertEquals(11890.0, magalu.priceInstallmentBrl!!, 0.01)

        val amazon = offers.first { it.store == "Amazon Brasil" }
        assertEquals(11899.0, amazon.priceCashBrl!!, 0.01)
        assertEquals(12, amazon.installmentsMax)
        assertEquals("https://www.amazon.com.br/dp/B0HFQJ122F?smid=X&th=1&tag=abc", amazon.url)
    }

    @Test
    fun parseBenchPromosHtmlParsesMultiStoreCardsAndIgnoresOutOfStock() {
        val html = """
            <div>
              <span class="h-fit w-20 text-sm font-semibold text-muted-foreground">Mercado Livre</span>
              <div><p><strong>R$ 11.184,00</strong> <span>à vista<!-- --></span></p>
              <span>ou<!-- --> <strong>R$ 11.180,00</strong> em <strong>10<!-- -->x</strong> de <strong>R$ 1.118,00</strong></span>
              <a href="https://meli.la/2vN7BfL"><span>ACESSAR</span></a></div>
            </div>
            <div>
              <span class="h-fit w-20 text-sm font-semibold text-muted-foreground">Samsung</span>
              <div><p><strong>R$ 12.869,10</strong> <span>à vista</span></p>
              <span>ou <strong>R$ 14.298,84</strong> em <strong>18x</strong> de <strong>R$ 794,38</strong></span>
              <a href="https://www.awin1.com/cread.php?ued=https%3A%2F%2Fwww.samsung.com%2Fbr%2Fbook6%2F"><span>ACESSAR</span></a></div>
            </div>
            <div>
              <span class="h-fit w-20 text-sm font-semibold text-muted-foreground">Magalu</span>
              <div><strong>Indisponível</strong></div>
            </div>
        """.trimIndent()

        val offers = LivePriceChecker.parseBenchPromosHtml(html, ceiling)
        assertEquals(2, offers.size)

        val ml = offers.first { it.store.contains("Mercado Livre") }
        assertEquals(11184.0, ml.priceCashBrl!!, 0.01)
        assertEquals(11180.0, ml.priceInstallmentBrl!!, 0.01)
        assertEquals(10, ml.installmentsMax)
        assertEquals("https://meli.la/2vN7BfL", ml.url)

        val samsung = offers.first { it.store == "Samsung Shop Brasil" }
        assertEquals(12869.10, samsung.priceCashBrl!!, 0.01)
        assertEquals(18, samsung.installmentsMax)
        assertEquals("https://www.samsung.com/br/book6/", samsung.url)
    }

    @Test
    fun parseSamsungVtexJsonPrefersAvailableSellerAndGeneralCreditNetwork() {
        val json = """
            [
              {
                "productName": "Samsung Galaxy Book6 Pro 16",
                "link": "https://shop.samsung.com/br/book6/p",
                "items": [
                  {
                    "nameComplete": "Galaxy Book6 Pro 16 Ultra X7 32GB 1TB",
                    "ean": "7892509150347",
                    "referenceId": [{"Key": "RefId", "Value": "NP960XJG-LG1BR"}],
                    "sellers": [
                      {
                        "commertialOffer": {
                          "AvailableQuantity": 0,
                          "Price": 14299.0,
                          "ListPrice": 14299.0,
                          "Installments": []
                        }
                      },
                      {
                        "commertialOffer": {
                          "AvailableQuantity": 42,
                          "Price": 14299.0,
                          "ListPrice": 14299.0,
                          "Installments": [
                            {"PaymentSystemName": "Pix", "PaymentSystemGroupName": "instantPayment", "NumberOfInstallments": 1, "InterestRate": 0.0, "Value": 12869.10, "TotalValuePlusInterestRate": 12869.10},
                            {"PaymentSystemName": "Cartão Exclusivo Loja", "PaymentSystemGroupName": "custom", "NumberOfInstallments": 24, "InterestRate": 0.0, "Value": 595.79, "TotalValuePlusInterestRate": 14299.0},
                            {"PaymentSystemName": "Visa", "PaymentSystemGroupName": "creditCardPaymentGroup", "NumberOfInstallments": 18, "InterestRate": 0.0, "Value": 794.38, "TotalValuePlusInterestRate": 14299.0}
                          ]
                        }
                      }
                    ]
                  }
                ]
              }
            ]
        """.trimIndent()

        val offers = LivePriceChecker.parseSamsungVtexJson(json, ceiling)
        assertEquals(1, offers.size)
        val o = offers.first()
        assertTrue(o.inStock)
        assertEquals(12869.10, o.priceCashBrl!!, 0.01)
        assertEquals(18, o.installmentsMax)
        assertEquals(14299.0, o.priceInstallmentBrl!!, 0.01)
    }

    @Test
    fun parseInterShopHtmlHandlesNormal1PctAndFlash21PctBuyZoneCashback() {
        val normalHtml = """
            <script id="__NEXT_DATA__" type="application/json">
            {"props":{"pageProps":{"productDetailsRes":{
              "name":"Notebook Samsung Galaxy Book6 Pro 16\" AMOLED Ultra X7 32GB 1TB",
              "skus":[{"fullName":"Notebook Samsung Galaxy Book6 Pro 16\" AMOLED Ultra X7 32GB 1TB","priceValue":12869.10,"fullCashbackPercentageValue":1,"fullCashbackValue":128.69,"fullLiquidPriceValue":12740.41}]
            }}}}
            </script>
        """.trimIndent()

        val normal = LivePriceChecker.parseInterShopHtml(normalHtml, ceiling)
        assertEquals(1, normal.size)
        assertEquals(12740.41, normal[0].priceEffectiveBrl!!, 0.01)
        assertEquals(1.0, normal[0].cashbackPct, 0.01)
        assertFalse(normal[0].inBuyZone)

        val flashHtml = """
            <script id="__NEXT_DATA__" type="application/json">
            {"props":{"pageProps":{"productDetailsRes":{
              "name":"Notebook Samsung Galaxy Book6 Pro 16\" AMOLED Ultra X7 32GB 1TB",
              "skus":[{"fullName":"Notebook Samsung Galaxy Book6 Pro 16\" AMOLED Ultra X7 32GB 1TB","priceValue":10449.0,"fullCashbackPercentageValue":21,"fullCashbackValue":2194.29,"fullLiquidPriceValue":8254.71}]
            }}}}
            </script>
        """.trimIndent()

        val flash = LivePriceChecker.parseInterShopHtml(flashHtml, ceiling)
        assertEquals(1, flash.size)
        assertEquals(8254.71, flash[0].priceEffectiveBrl!!, 0.01)
        assertEquals(21.0, flash[0].cashbackPct, 0.01)
        assertTrue(flash[0].inBuyZone)
    }

    @Test
    fun parseBoletandoHtmlExtractsProductJsonLdAndVerifiedDate() {
        val html = """
            <div>Preço verificado em 14/12/2026</div>
            <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "Notebook Ultrafino Samsung Galaxy Book6 Pro, 16\", Ultra X7 358H, 32GB RAM, 1TB SSD – NP960XJG-LG1BR",
              "additionalProperty": [
                {"@type": "PropertyValue", "name": "Modelo", "value": "NP960XJG-LG1BR"},
                {"@type": "PropertyValue", "name": "EAN", "value": "7892509150347"}
              ],
              "offers": {
                "@type": "Offer",
                "price": "12869.10",
                "availability": "https://schema.org/InStock",
                "url": "https://boletando.com/ir/261310/501/",
                "seller": {"@type": "Organization", "name": "Samsung BR"}
              }
            }
            </script>
        """.trimIndent()

        val (offers, verified) = LivePriceChecker.parseBoletandoHtml(html, ceiling)
        assertEquals(1, offers.size)
        assertEquals("Preço verificado em 14/12/2026", verified)
        assertEquals("Samsung Shop Brasil", offers[0].store)
        assertEquals(12869.10, offers[0].priceEffectiveBrl!!, 0.01)
        assertTrue(offers[0].inStock)
    }

    @Test
    fun consolidateOffersMergesCouponAndInstallmentsAcrossSources() {
        val qncSamsung = LiveOffer(
            source = "Qual Notebook Comprar",
            corroboratedBy = listOf("Qual Notebook Comprar"),
            store = "Samsung Shop Brasil",
            title = PriceUtils.PRODUCT_NAME,
            sku = PriceUtils.TARGET_SKU,
            priceCashBrl = 10889.0,
            priceEffectiveBrl = 10889.0,
            priceListBrl = 12869.0,
            priceInstallmentBrl = null,
            installmentsMax = null,
            installmentDetail = null,
            coupon = "MEUDESCONTO",
            cashbackPct = 0.0,
            cashbackBrl = 0.0,
            paymentSummary = "À vista c/ MEUDESCONTO",
            url = "https://shop.samsung.com/br/book6/p",
            inStock = true,
            inBuyZone = false
        )
        val vtexSamsung = LiveOffer(
            source = "Samsung Shop VTEX",
            corroboratedBy = listOf("Samsung Shop VTEX"),
            store = "Samsung Shop Brasil",
            title = PriceUtils.PRODUCT_NAME,
            sku = PriceUtils.TARGET_SKU,
            priceCashBrl = 12869.10,
            priceEffectiveBrl = 12869.10,
            priceListBrl = 14299.0,
            priceInstallmentBrl = 14299.0,
            installmentsMax = 18,
            installmentDetail = "18x s/ juros de R$ 794,38",
            coupon = null,
            cashbackPct = 0.0,
            cashbackBrl = 0.0,
            paymentSummary = "Pix ou 18x",
            url = "https://shop.samsung.com/br/book6/p",
            inStock = true,
            inBuyZone = false
        )

        val merged = LivePriceChecker.consolidateOffers(listOf(qncSamsung, vtexSamsung), ceiling)
        assertEquals(1, merged.size)
        assertEquals(10889.0, merged[0].priceEffectiveBrl!!, 0.01)
        assertEquals("MEUDESCONTO", merged[0].coupon)
        assertEquals(18, merged[0].installmentsMax)
        assertEquals(14299.0, merged[0].priceInstallmentBrl!!, 0.01)
        assertEquals(2, merged[0].corroboratedBy.size)
    }

    @Test
    fun aggregateLiveReportDemotesOutOfStockAndMatchesV2Contract() {
        val oosCheap = LiveOffer(
            source = "Boletando",
            corroboratedBy = listOf("Boletando"),
            store = "Amazon Brasil",
            title = PriceUtils.PRODUCT_NAME,
            sku = PriceUtils.TARGET_SKU,
            priceCashBrl = 8500.0,
            priceEffectiveBrl = 8500.0,
            priceListBrl = null,
            priceInstallmentBrl = null,
            installmentsMax = null,
            installmentDetail = null,
            coupon = null,
            cashbackPct = 0.0,
            cashbackBrl = 0.0,
            paymentSummary = "Esgotado",
            url = "https://www.amazon.com.br/dp/B0HFQJ122F",
            inStock = false,
            inBuyZone = false
        )
        val inStockInter = LiveOffer(
            source = "Inter Shop",
            corroboratedBy = listOf("Inter Shop"),
            store = "Inter Shop (Parceiro Samsung)",
            title = PriceUtils.PRODUCT_NAME,
            sku = PriceUtils.TARGET_SKU,
            priceCashBrl = 10449.0,
            priceEffectiveBrl = 8254.71,
            priceListBrl = 10449.0,
            priceInstallmentBrl = null,
            installmentsMax = null,
            installmentDetail = null,
            coupon = null,
            cashbackPct = 21.0,
            cashbackBrl = 2194.29,
            paymentSummary = "21% cashback",
            url = LivePriceChecker.INTER_SHOP_URL,
            inStock = true,
            inBuyZone = true
        )

        val report = LivePriceChecker.aggregateLiveReport(
            sources = listOf(
                LiveSourceResult("boletando", "Boletando", LivePriceChecker.BOLETANDO_URL, "Indisponível", 200, 410, null, "OOS", listOf(oosCheap)),
                LiveSourceResult("inter", "Inter Shop", LivePriceChecker.INTER_SHOP_URL, "OK", 200, 520, "21% cashback", "OK", listOf(inStockInter))
            ),
            targetCeilingBrl = ceiling,
            historicalLowEffectiveBrl = 8254.70
        )

        assertTrue(report.inBuyZone)
        assertEquals("effective", report.buyZoneTrigger)
        assertEquals(1, report.storesCount)
        assertEquals("Inter Shop (Parceiro Samsung)", report.consolidatedOffers[0].store)
        assertFalse(report.consolidatedOffers[1].inStock)

        val json = report.toJson()
        assertEquals(true, json.getBoolean("in_buy_zone"))
        assertEquals("effective", json.getString("buy_zone_trigger"))
        assertEquals(21.0, json.getDouble("best_effective_cashback_pct"), 0.01)
        assertEquals(2, json.getJSONArray("consolidated_offers").length())
    }
}
